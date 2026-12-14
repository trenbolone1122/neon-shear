/**
 * Froxel lighting and integration, authored in WGSL to allow native depth
 * comparisons against Three's shadow maps and independent pass timestamps.
 * All quantities are linear HDR. Neither stage applies display transfer,
 * exposure, bloom or a second fog colour over the composed image.
 */
import { interior,side } from './light-field';
import { curve,offset,type Shape } from './strata';

export function scatteringProgram({width,height,layers}:Shape) {
  const common=`
const WIDTH = ${width}u;
const HEIGHT = ${height}u;
const ZCOUNT = ${layers}u;
const RESOLUTION = vec2f(f32(WIDTH), f32(HEIGHT));
const SLICES = f32(ZCOUNT);
const DEPTH_SCALE = ${offset}.0;
const DEPTH_CURVE = ${curve};
const CELL_SIZE = ${interior}.0;
const PADDED_CELL = ${side}.0;

struct WorkLamp {
  originRange: vec4f,
  forwardCos: vec4f,
  scatterPower: vec4f,
}
struct Constants {
  eyeTime: vec4f,
  horiz: vec4f,
  vert: vec4f,
  axisLevel: vec4f,
  persistence: vec4f,
  world: vec4f,
  atlas: vec4f,
  moon: vec4f,
  lastClip: mat4x4f,
  sunTransform: mat4x4f,
  arcA: mat4x4f,
  arcB: mat4x4f,
  spots: array<WorkLamp, 2>,
  weather: vec4f,
  pit: vec4f,
  fan: vec4f,
  impeller: vec4f,
}
@group(0) @binding(0) var<uniform> c: Constants;

// Mirror rays occupy a half-resolution strip below the main frustum.
// Their physical path starts at the reflecting plane, not at the virtual
// eye. Otherwise a black puddle gets a second cloud of luminous milk.
fn uvFor(pixel: vec2f, mirror: bool) -> vec2f {
  if (mirror) {
    return (pixel - vec2f(0., RESOLUTION.y)) * 2. / RESOLUTION;
  }
  return pixel / RESOLUTION;
}
fn rayFor(uv: vec2f, mirror: bool) -> vec3f {
  let q = uv * vec2f(2., -2.) + vec2f(-1., 1.);
  let right = select(q.x, -q.x, mirror);
  let a = c.axisLevel.xyz + c.horiz.xyz * right + c.vert.xyz * q.y;
  return vec3f(a.x, select(a.y, -a.y, mirror), a.z);
}
fn distanceAt(z: f32) -> f32 {
  return DEPTH_SCALE * (exp2(DEPTH_CURVE * z / SLICES) - 1.);
}
fn validCell(g: vec3u, mirrored: bool) -> bool {
  if (mirrored && (g.x >= WIDTH/2u || g.y >= HEIGHT + HEIGHT/2u || c.axisLevel.w < -1000.)) {return false;}
  return g.x < WIDTH && g.z < ZCOUNT;
}
`;
  const inject=common+`
@group(0) @binding(1) var previous: texture_3d<f32>;
@group(0) @binding(2) var incoming: texture_storage_3d<rgba16float, write>;
@group(0) @binding(3) var air: texture_3d<f32>;
@group(0) @binding(4) var rankTile: texture_2d<f32>;
@group(0) @binding(5) var neighbourhood: texture_2d<f32>;
@group(0) @binding(6) var addresses: texture_3d<f32>;
@group(0) @binding(7) var irradiance: texture_3d<f32>;
@group(0) @binding(8) var linearClamp: sampler;
@group(0) @binding(9) var linearWrap: sampler;
@group(0) @binding(10) var sun: texture_depth_2d;
@group(0) @binding(11) var workA: texture_depth_2d;
@group(0) @binding(12) var workB: texture_depth_2d;
@group(0) @binding(13) var contact: sampler_comparison;

// One page-table fetch irrespective of the number of light sources.
// Aprons on the bricks include the lookup on the opposite edge.
fn lightAt(p: vec3f) -> vec3f {
  let local = (p - c.world.xyz) * c.world.w;
  let cell = floor(local);
  let tag = textureLoad(addresses, vec3i(cell), 0);
  if (tag.a < .5 || any(cell < vec3f(0.)) || any(cell >= vec3f(textureDimensions(addresses)))) {
    return vec3f(0.);
  }
  let start = round(tag.rgb * 255.) * PADDED_CELL + 1.;
  let sampleUV = (start + (local-cell) * CELL_SIZE) * c.atlas.xyz;
  let incident = textureSampleLevel(irradiance, linearClamp, sampleUV, 0.).rgb;
  return incident * incident * 4.62962963;
}

fn visibility(shadows: texture_depth_2d, q: vec4f, bias: f32) -> f32 {
  let uv = q.xyz / max(q.w, .00001);
  if (q.w <= .00001 || any(uv < vec3f(0.)) || any(uv > vec3f(1.))) {return 0.;}
  let raw = textureSampleCompareLevel(shadows,contact,vec2f(uv.x,1.-uv.y),uv.z + c.atlas.w*bias);
  let edge = min(uv.xy,vec2f(1.)-uv.xy);
  return raw * smoothstep(0.,.057,min(edge.x,edge.y));
}

// Slightly forward-weighted phase function. Attenuation includes the
// barn doors, finite source radius and the cut in a gobo or a staircase.
fn searchlight(light: WorkLamp, shadows: texture_depth_2d, mat: mat4x4f, p: vec3f, dir: vec3f) -> vec3f {
  let origin = light.originRange;
  let r = p - origin.xyz;
  let d2 = dot(r, r) + .0001;
  let fraction = d2 * origin.w * origin.w;
  if (fraction > 1. || light.scatterPower.w <= .00001) {return vec3f(0.);}
  let outward = r * inverseSqrt(d2);
  let th = dot(outward, light.forwardCos.xyz);
  let aperture = max(.007, 1. - light.forwardCos.w);
  let angle = (1.-th)/aperture;
  if (angle >= 1.) {return vec3f(0.);}
  let shaft = exp2(-2.67 * angle) * (1. - smoothstep(.66,1.,angle));
  let lit = visibility(shadows,mat * vec4f(p,1.),.00017);
  let falloff = (1.-fraction) * (1.-fraction) / (13.+d2);
  let phase = .64 + .235 / (1.155 + dot(outward,dir));
  return light.scatterPower.rgb * (light.scatterPower.w * shaft * lit * falloff * phase);
}

// The flood behind the physical intake follows its rotating vanes.
// Integrate the transmitted shafts, not a camera-facing glow disc.
fn pumpLight(p: vec3f, dir: vec3f) -> vec3f {
  let t = p-c.fan.xyz;
  let d = dot(t,c.impeller.xyz);
  if (d < 0. || d > 24.) {return vec3f(0.);}
  let centre = vec2f(dot(t,vec3f(c.impeller.z,0.,-c.impeller.x)),t.y);
  let radius = length(centre);
  let blur = .067*d;
  let edge = c.fan.w + .124*d;
  if (radius > edge+1.) {return vec3f(0.);}
  let cover = smoothstep(.68,1.31+blur,radius) * (1.-smoothstep(edge-1.48-blur,edge+.88,radius));
  let radial = atan2(centre.y, centre.x + .00001);
  let tBlade = clamp((radius-1.116)/4.562,0.,1.);
  let twist = sign(c.impeller.w)*(.233*tBlade+.279*tBlade*tBlade);
  let width = .169+.278*(1.-tBlade)*(1.-tBlade)+.068*sin(tBlade*3.14159265);
  let blades = cos(8. * (radial - c.eyeTime.w*c.impeller.w - twist));
  let aperture = mix(.21+.79*(1.-smoothstep(cos(4.*width)-.22,cos(4.*width)+.22,blades)), .61, smoothstep(4.,19.,d));
  let flux = (1.-smoothstep(.36,24.,d)) * cover * aperture;
  let phase = .34+.282/(1.19+dot(c.impeller.xyz,dir));
  return vec3f(.686,.811,1.) * (phase * flux * .301);
}

// History is per LOCAL cell before integration. Reprojecting an integrated
// colour instead would carry the old foreground across a newly opened door.
fn remembered(point: vec3f, val: vec4f, mirror: bool) -> vec4f {
  if (c.persistence.x <= .0001) {return val;}
  var oldP = point;
  if (mirror) {
    if (abs(c.persistence.z - c.axisLevel.w) > .02) {return val;}
    oldP.y = 2.*c.persistence.z - point.y;
  }
  let clip = c.lastClip * vec4f(oldP,1.);
  if(clip.w <= .1 || clip.w > 239.) {return val;}
  var uv = clip.xy / clip.w * vec2f(.5,-.5) + vec2f(.5);
  let borders = min(uv,1.-uv);
  // A stationary pixel at the centre of the outermost cell has a full
  // history footprint. Reject only taps that actually cross the frustum;
  // the main and reflected histories share a texture, not a border.
  let room = borders * RESOLUTION * select(1.,.5,mirror);
  let blendBorder = smoothstep(0.,.499,min(room.x,room.y));
  if (blendBorder < .001) {return val;}
  let slice = log2(1.+clip.w/DEPTH_SCALE)/DEPTH_CURVE;
  if (mirror) {uv=vec2f((1.-uv.x)*.5, 1.+uv.y*.5);}
  uv.y = uv.y * (2./3.);
  let history = textureSampleLevel(previous,linearClamp,vec3f(uv,slice),0.);
  let allowance = vec4f(.067,.077,.077,.0073) + val*vec4f(.492,.492,.492,.146);
  let bounded = clamp(history,val-allowance,val+allowance);
  let delta = abs(history.a-val.a)/(val.a+.0031);
  let change = length(history.rgb-val.rgb)/(.079+length(val.rgb));
  let stable = (1. - .91*smoothstep(.098,.581,delta)) *
               (1. - .82*smoothstep(.28,.83,change)) * blendBorder;
  return mix(val,bounded,c.persistence.x*stable);
}

@compute @workgroup_size(4,4,4)
fn inject(@builtin(global_invocation_id) cell: vec3u) {
  let mirror = cell.y >= HEIGHT;
  if (!validCell(cell,mirror)) {return;}
  let centre = vec2f(cell.xy)+.5;
  let pixel = uvFor(centre,mirror);
  let sampleKey = (cell.xy + vec2u(11u,23u)*cell.z) & vec2u(63u);
  let blue = textureLoad(rankTile,vec2i(sampleKey),0).rgb;
  let sequence = fract(blue + vec3f(.754877666,.56984029,.43844718) * c.persistence.y) - .5;
  let jitter = sequence * vec3f(.794,.794,.876);
  let ray = rayFor(uvFor(centre+jitter.xy,mirror),mirror);
  let depth = distanceAt(f32(cell.z)+.5+jitter.z);
  var eye = c.eyeTime.xyz;
  if(mirror) {eye.y=2.*c.axisLevel.w-eye.y;}
  let position = eye + ray*depth;
  let dir = normalize(ray);
  let distance = length(ray)*depth;
  let nominal = eye + rayFor(pixel,mirror) * distanceAt(f32(cell.z)+.5);
  if(mirror && nominal.y < c.axisLevel.w - .81) {
    textureStore(incoming,vec3i(cell),vec4f(0.));
    return;
  }

  let cityUV = (position.xz-c.world.xz)*c.world.w/vec2f(textureDimensions(addresses).xz);
  let zone = textureSampleLevel(neighbourhood,linearClamp,cityUV,0.);
  let height = position.y - (120.*zone.x-90.);
  let floorBank = 1.-smoothstep(-5.7,3.43,height);
  let below = 1.-smoothstep(-20.,-1.,height);
  let rise = smoothstep(1.3,33.,height);
  let pit = position - c.pit.xyz;
  let canyon = (1.-smoothstep(10.,c.pit.w,length(pit.xz*vec2f(1.051,.733)))) *
    (1.-smoothstep(4.,29.,pit.y));
  let large = textureSampleLevel(air,linearWrap,position*vec3f(.026,.052,.031)
                    +c.eyeTime.w*vec3f(.019,-.007,-.009),0.);
  let filament = textureSampleLevel(air,linearWrap,position.yzx*vec3f(.129,.079,.108)
                    +c.eyeTime.w*vec3f(-.022,-.04,.096)+large.bgr*.128,0.).g;
  let turbulence = clamp(.39+.682*large.x+.293*large.y+.207*filament,.57,1.48);
  let floorCurl = smoothstep(.43,.76,large.g*.6+filament*.4);
  let sink = max(floorBank,below*.87);
  let relative = 1.+.386*sink+1.34*below-.339*rise+.281*floorCurl*floorBank;
  let near = smoothstep(2.46,16.58,distance);
  let sigma = (.026+.974*near) * (zone.g*.1 + below*.018) * relative * turbulence;

  // Keep the black level of near materials: dark cover is genuinely dark,
  // while openings admit dispersed shaft light and dense blue sky bounce.
  let moonUV = c.sunTransform*vec4f(position,1.);
  let aperture = smoothstep(5.,27.,height) * (1.-smoothstep(35.,61.,distance));
  let shade = mix(aperture,visibility(sun,moonUV,.000081),c.moon.w);
  let cosine = dot(dir,c.moon.xyz);
  let phase = .669+.196/(1.113-cosine);
  var ambient = mix(vec3f(.026,.075,.125),vec3f(.139,.067,.074),zone.z);
  ambient = mix(ambient,vec3f(.009,.157,.194),zone.w);
  ambient = mix(ambient,vec3f(.009,.204,.223),canyon*.59+below*.33);
  ambient = mix(ambient,vec3f(.066,.128,.174),rise*.627);
  let mist = ambient*(.371+.148*large.y+.137*rise+.169*below+.118*canyon);
  let moonshaft = vec3f(.046,.096,.135) * shade * phase * (1.06-.49*below);
  let light = lightAt(position);
  var shafts = searchlight(c.spots[0],workA,c.arcA,position,dir);
  shafts += searchlight(c.spots[1],workB,c.arcB,position,dir);
  shafts += pumpLight(position,dir);
  let diffuse = light*(.281+.181*filament);
  let result = vec4f(mist + moonshaft + shafts + diffuse,sigma);
  textureStore(incoming,vec3i(cell),remembered(nominal,result,mirror));
}
`;
  const integrate=common+`
@group(0) @binding(1) var gathered: texture_3d<f32>;
@group(0) @binding(2) var integral: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(8,8,1)
fn accumulate(@builtin(global_invocation_id) column: vec3u) {
  let mirror = column.y >= HEIGHT;
  if (!validCell(column,mirror)) {return;}
  let pixel = uvFor(vec2f(column.xy)+.5,mirror);
  let ray = rayFor(pixel,mirror);
  let scale = length(ray);
  var segmentStart = 0.;
  if (mirror) {
    segmentStart = (c.eyeTime.y-c.axisLevel.w)/max(.000001,ray.y);
  }
  let entrance = segmentStart;
  var colour = vec3f(0.);
  var through = 1.;
  for (var z = 0u; z < ZCOUNT; z++) {
    let next = distanceAt(f32(z+1u));
    let lengthMetres = max(0.,next-segmentStart)*scale;
    let address = vec3i(vec3u(column.xy,z));
    let volume = textureLoad(gathered,address,0);
    let segment = exp2(-1.44269504*volume.w*lengthMetres);
    colour += volume.rgb * ((1.-segment)*through);
    through *= segment;
    // Preserve opaque, unlit forms crossing a bright volume. Near the
    // viewer the return cone of a scattering path is small; concentrated
    // shafts develop in the air behind the silhouette. Do this in path
    // metres after the reflection point, not by lifting the black level
    // or changing the colour of the source material in the compositor.
    let returnPath = max(0.,next-entrance)*scale;
    let cone = .109+.891*smoothstep(5.,36.,returnPath);
    textureStore(integral,address,vec4f(colour*cone,through));
    segmentStart=max(segmentStart,next);
  }
}
`;
  return {inject,integrate};
}
