/**
 * Service bars of the viaduct, Customs Square, lift throat and outfall.
 * The survey point is CLEAR AIR just ahead of an actual optical stack.
 * The press, the shadow camera, the retaining arm and the castable world
 * shell use the same station coordinates. The two-millimetre seams in the
 * lens and the cooling fins are not independent collision objects.
 */
import {District,V,at,frame,type Section} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {black,coal,iron,oxide,steel,wax,zinc,pair} from './hardware';
import {tubeShell} from './suspension';
import type {Vec3} from '../shared/contracts';

type Rail={
  site:number;eye:Point;target:Point;root:Point;tint:number;
  power:number;angle:number;reach:number;mist:number;width:number;
};
/** Coordinates are (across, height above datum, metres DOWN the section).
 * The foot of a yoke is selected on a real roof, wall, gallery or bow, not
 * on the camera ray. Attachment feet may penetrate the backing structure. */
const rails:Rail[]=[
  {site:0,eye:[5.62,11.38,33.61],target:[3.37,.1,21.83],root:[8.62,12.287,34.13],
    tint:0xd7edff,power:3426,angle:.254,reach:32,mist:.184,width:2.839},
  {site:0,eye:[-6.11,8.24,22.86],target:[-5.59,1.1,14.33],root:[-8.29,8.751,23.32],
    tint:0x59c6ff,power:264,angle:.382,reach:15,mist:.054,width:1.368},
  {site:0,eye:[3.83,11.13,45.36],target:[2.77,.28,34.15],root:[4.862,12.717,44.86],
    tint:0xeaf7ff,power:2403,angle:.48,reach:26,mist:.323,width:2.621},
  {site:2,eye:[-6.72,6.37,14.68],target:[-3.06,.26,8.67],root:[-7.607,7.064,14.746],
    tint:0xff301d,power:589,angle:.558,reach:16,mist:.083,width:1.017},
  {site:2,eye:[9.51,12.09,28.86],target:[-.739,-.2,17.38],root:[10.939,13.02,29.676],
    tint:0x399dff,power:1893,angle:.311,reach:29,mist:.196,width:1.741},
  {site:2,eye:[5.73,10.72,39.39],target:[2.34,.04,29.35],root:[5.92,12.283,43.21],
    tint:0x8ad6ff,power:1765,angle:.477,reach:25,mist:.115,width:1.927},
  {site:3,eye:[9.62,12.87,20.76],target:[-2.77,-.62,5.69],root:[10.671,13.43,21.69],
    tint:0x41e8e1,power:3146,angle:.472,reach:39,mist:.242,width:2.73},
  {site:3,eye:[-3.041,8.792,24.12],target:[3.287,-3.191,14.824],root:[-6.78,9.19,24.474],
    tint:0xff9038,power:1692,angle:.314,reach:31,mist:.106,width:1.981},
  {site:3,eye:[4.791,17.114,38.228],target:[-3.02,-3.815,21.763],root:[14.891,17.982,38.737],
    tint:0x47e6ec,power:3297,angle:.52,reach:42,mist:.328,width:3.037},
  {site:46,eye:[-7.47,6.11,11.34],target:[3.92,-4.81,5.72],root:[-9.27,7.89,11.87],
    tint:0x8bcaff,power:2946,angle:.329,reach:36,mist:.188,width:2.137},
  {site:46,eye:[10.13,4.48,23.16],target:[-3.14,-7.77,14.11],root:[11.521,5.921,23.891],
    tint:0x659dff,power:3915,angle:.243,reach:33,mist:.331,width:2.863},
  {site:46,eye:[-4.28,-.22,36.93],target:[4.63,-9.67,24.94],root:[-11.842,.871,36.319],
    tint:0x68daff,power:1960,angle:.26,reach:27,mist:.26,width:2.044},
  {site:48,eye:[8.41,9.6,9.87],target:[-3.424,-6.66,2.848],root:[10.692,10.71,10.349],
    tint:0xff712f,power:1921,angle:.363,reach:31,mist:.179,width:1.947},
  // The crowns of the pressure bows are a few metres higher than the
  // receiving floodgates. Cut an oblique shaft across the travel line
  // from the real upright, down into the opposite steel half-pipe.
  {site:13,eye:[6.37,4.96,6.53],target:[-3.48,-3.69,1.02],root:[12.13,4.119,5.81],
    tint:0xc3ffef,power:3118,angle:.417,reach:26,mist:.204,width:2.616},
  {site:13,eye:[-8.57,5.91,14.67],target:[3.32,-5.17,6.81],root:[-11.73,7.24,13.33],
    tint:0x63c7ff,power:3319,angle:.341,reach:32,mist:.166,width:1.991},
  {site:13,eye:[6.84,2.76,30.23],target:[-3.1,-7.34,21.3],root:[11.71,3.3,29.47],
    tint:0xff9748,power:2387,angle:.31,reach:29,mist:.214,width:2.43},
  {site:15,eye:[-9.61,3.89,9.66],target:[2.35,-5.43,4.65],root:[-13.07,5.4,8.05],
    tint:0xff7434,power:2981,angle:.316,reach:24,mist:.167,width:2.116},
  {site:15,eye:[5.177,2.365,22.14],target:[-4.121,-8.956,14.371],root:[9.261,3.97,22.991],
    tint:0x81fff2,power:3679,angle:.342,reach:36,mist:.156,width:2.304},
  {site:50,eye:[7.42,5.48,7.61],target:[-.21,-5.44,1.712],root:[12.961,6.071,7.116],
    tint:0xff955b,power:2726,angle:.447,reach:23,mist:.154,width:2.233},
  {site:50,eye:[-4.762,2.764,23.492],target:[5.63,-6.87,15.363],root:[-8.86,3.918,23.711],
    tint:0x69caff,power:3612,angle:.325,reach:32,mist:.264,width:2.623},
  {site:52,eye:[-9.875,4.51,11.33],target:[2.673,-4.81,5.199],root:[-13.729,6.349,10.443],
    tint:0x8affff,power:2852,angle:.341,reach:33,mist:.209,width:1.846},
  {site:52,eye:[4.271,1.727,29.14],target:[-5.91,-8.69,21.14],root:[9.67,3.743,29.214],
    tint:0xff9752,power:3011,angle:.344,reach:31,mist:.238,width:2.098},
  {site:89,eye:[5.773,6.114,8.84],target:[-4.332,-4.787,3.63],root:[10.709,7.373,9.204],
    tint:0x8dafff,power:3541,angle:.42,reach:27,mist:.231,width:2.547},
  {site:89,eye:[-9.307,3.979,26.364],target:[1.61,-6.95,16.121],root:[-13.776,5.614,27.132],
    tint:0xf91677,power:3062,angle:.346,reach:34,mist:.289,width:2.144},
  {site:91,eye:[-6.428,5.111,8.743],target:[4.71,-4.819,1.171],root:[-10.488,6.619,8.931],
    tint:0xb55cff,power:3291,angle:.368,reach:28,mist:.194,width:2.764},
  {site:91,eye:[9.313,3.113,27.884],target:[-.796,-7.445,18.612],root:[13.788,4.321,28.612],
    tint:0x63eaff,power:2976,angle:.338,reach:31,mist:.233,width:1.828},
  // Railhead · lamps on the underside of the live express line,
  // then the passenger bridge and the double-clock headhouse.
  {site:19,eye:[4.121,5.696,3.563],target:[-2.728,1.537,-2.741],root:[4.338,6.292,3.297],
    tint:0xa1edff,power:1193,angle:.451,reach:19,mist:.138,width:1.96},
  {site:25,eye:[-4.162,6.278,6.744],target:[2.517,-2.3,1.188],root:[-4.888,7.566,6.391],
    tint:0xff582d,power:2098,angle:.412,reach:24,mist:.163,width:2.144},
  {site:25,eye:[12.281,6.161,7.26],target:[9.116,-.716,.172],root:[12.371,7.691,6.094],
    tint:0x63e6ff,power:2273,angle:.411,reach:25,mist:.172,width:2.309},
  {site:26,eye:[-4.547,10.182,9.826],target:[2.871,.118,2.734],root:[-4.371,12.749,10.931],
    tint:0x82f9ff,power:1724,angle:.376,reach:23,mist:.182,width:2.101},
  {site:26,eye:[4.247,8.481,21.613],target:[-2.831,.224,15.311],root:[4.851,9.672,21.611],
    tint:0xff7044,power:1583,angle:.462,reach:20,mist:.127,width:1.727},
  {site:27,eye:[6.414,8.411,10.773],target:[-.318,.037,.414],root:[8.219,9.413,10.882],
    tint:0x99f3ff,power:2061,angle:.427,reach:24,mist:.189,width:2.177},
  {site:27,eye:[-6.334,13.842,24.813],target:[1.477,3.657,12.79],root:[-6.365,15.331,25.327],
    tint:0xff6138,power:3338,angle:.384,reach:29,mist:.257,width:2.398},
  {site:28,eye:[-7.447,11.758,13.487],target:[3.461,.163,3.679],root:[-8.647,13.677,13.714],
    tint:0x67ccff,power:4461,angle:.433,reach:36,mist:.226,width:2.913},
  {site:28,eye:[8.591,11.349,23.164],target:[-3.891,.181,11.648],root:[10.135,13.592,23.314],
    tint:0xff7131,power:4526,angle:.374,reach:36,mist:.237,width:2.714},
  {site:28,eye:[-8.972,12.211,33.511],target:[3.377,.141,23.617],root:[-10.176,13.513,33.781],
    tint:0xaeeff7,power:3627,angle:.396,reach:32,mist:.208,width:2.423},
  {site:29,eye:[12.533,8.846,22.342],target:[4.338,.227,13.611],root:[14.363,10.279,22.966],
    tint:0xff9361,power:2913,angle:.421,reach:28,mist:.182,width:2.419},
  {site:30,eye:[-5.619,8.966,14.319],target:[3.681,.128,5.771],root:[-8.378,10.274,15.316],
    tint:0xff673d,power:2436,angle:.416,reach:26,mist:.217,width:2.169},
  {site:30,eye:[8.371,9.991,19.319],target:[-1.368,.281,14.63],root:[10.071,13.262,18.296],
    tint:0x79d9ff,power:2739,angle:.412,reach:28,mist:.181,width:2.419},
  {site:31,eye:[-4.693,9.773,6.891],target:[-7.629,-1.916,9.854],root:[-8.945,13.412,12.726],
    tint:0x9be6ff,power:1457,angle:.489,reach:23,mist:.164,width:1.649},
  {site:32,eye:[-7.136,9.539,12.763],target:[.763,.191,7.798],root:[-8.113,10.926,13.241],
    tint:0xff8539,power:1742,angle:.439,reach:27,mist:.198,width:2.048},
  {site:32,eye:[6.547,9.141,14.366],target:[7.052,6.697,21.796],root:[7.196,10.517,14.441],
    tint:0x9ee8ff,power:1196,angle:.496,reach:22,mist:.149,width:1.631},
  {site:33,eye:[-3.391,11.824,2.466],target:[4.292,-4.804,15.267],root:[-4.969,13.691,1.741],
    tint:0xff9c52,power:3476,angle:.399,reach:33,mist:.246,width:2.241},
  {site:34,eye:[7.569,9.921,7.533],target:[-2.417,.028,15.183],root:[8.431,11.813,6.244],
    tint:0x5dd4ff,power:2408,angle:.492,reach:27,mist:.197,width:2.439},
  {site:35,eye:[6.872,12.124,6.411],target:[-3.446,-3.566,7.418],root:[7.961,15.877,6.186],
    tint:0xff7144,power:3814,angle:.472,reach:35,mist:.303,width:2.741},
  {site:36,eye:[-12.747,12.413,10.236],target:[-6.226,.044,18.716],root:[-13.314,13.247,9.764],
    tint:0x9fdfff,power:3411,angle:.448,reach:31,mist:.189,width:2.687},
  {site:36,eye:[11.466,11.853,11.399],target:[6.819,.164,6.647],root:[12.379,13.682,10.193],
    tint:0xff8443,power:2867,angle:.411,reach:28,mist:.185,width:2.314},
  {site:36,eye:[14.349,12.891,24.023],target:[1.851,.004,31.52],root:[17.784,14.610,25.196],
    tint:0x76edff,power:4619,angle:.367,reach:43,mist:.207,width:2.887},
  {site:36,eye:[-14.124,11.269,30.942],target:[-3.511,.041,33.673],root:[-16.189,13.149,30.17],
    tint:0xff6b52,power:4378,angle:.489,reach:31,mist:.184,width:2.518},
  {site:36,eye:[3.873,14.063,44.484],target:[.108,22.631,46.937],root:[5.716,14.494,46.913],
    tint:0xceecff,power:1419,angle:.476,reach:19,mist:.167,width:2.041},
  // Solar collectors: mount pairs on alternate beams. Long throw
  // sodium colour on the western bay, cool recovery light opposite.
  {site:70,eye:[-4.391,10.451,8.387],target:[1.584,.226,3.56],root:[-4.174,12.887,8.617],
    tint:0x9de5ff,power:1926,angle:.488,reach:23,mist:.163,width:2.211},
  {site:71,eye:[-8.756,10.961,19.391],target:[.276,-3.481,6.692],root:[-9.441,12.117,21.059],
    tint:0xffb45a,power:5198,angle:.313,reach:43,mist:.294,width:2.483},
  {site:72,eye:[5.981,12.691,10.279],target:[-3.208,.027,3.612],root:[6.251,15.268,11.23],
    tint:0xa8f9ff,power:3195,angle:.397,reach:29,mist:.215,width:2.726},
  {site:73,eye:[8.279,13.474,19.591],target:[-2.792,-2.161,4.322],root:[9.516,14.079,21.147],
    tint:0x77cfff,power:5368,angle:.316,reach:41,mist:.276,width:2.621},
  {site:74,eye:[-5.779,10.392,10.145],target:[1.198,.067,3.691],root:[-6.343,12.539,11.327],
    tint:0xffaa5f,power:2244,angle:.416,reach:24,mist:.183,width:2.474},
  {site:75,eye:[-8.456,10.179,19.931],target:[.636,-2.167,5.478],root:[-9.566,11.892,21.015],
    tint:0xffbb66,power:5627,angle:.259,reach:43,mist:.274,width:2.713},
  {site:76,eye:[-11.352,12.09,16.137],target:[4.293,.296,5.731],root:[-18.185,13.364,18.838],
    tint:0x87eaff,power:4757,angle:.39,reach:38,mist:.257,width:3.031},
  {site:76,eye:[12.453,13.117,23.737],target:[-1.554,.144,16.493],root:[18.261,14.268,23.616],
    tint:0xffbd67,power:5261,angle:.477,reach:35,mist:.284,width:3.138},
  {site:76,eye:[-9.11,10.682,37.066],target:[2.056,.392,28.19],root:[-10.829,11.173,39.059],
    tint:0xffebc2,power:3558,angle:.391,reach:34,mist:.187,width:2.664},
  {site:76,eye:[11.43,10.436,37.838],target:[9.676,.397,29.366],root:[12.174,11.218,39.129],
    tint:0x5beadf,power:2358,angle:.454,reach:26,mist:.163,width:2.149},
  {site:77,eye:[-5.371,8.161,6.993],target:[3.452,.271,3.714],root:[-6.117,9.156,6.764],
    tint:0xf8e9c4,power:1531,angle:.465,reach:23,mist:.142,width:1.91},
  // Indirect light from the spectrum is broad. These optical bars
  // trace a narrower edge on the studio, the rack and both shunts.
  {site:86,eye:[-3.913,4.896,9.861],target:[1.363,.027,3.929],root:[-4.623,5.782,10.072],
    tint:0x81caff,power:983,angle:.443,reach:18,mist:.112,width:1.331},
  {site:86,eye:[3.877,4.821,21.34],target:[-1.312,.413,13.156],root:[4.782,5.724,22.718],
    tint:0xff3872,power:1026,angle:.39,reach:19,mist:.124,width:1.53},
  {site:86,eye:[-3.488,4.936,27.219],target:[-1.057,.136,22.168],root:[-4.67,5.829,27.658],
    tint:0xae84ff,power:862,angle:.41,reach:15,mist:.104,width:1.32},
  {site:87,eye:[2.66,4.897,8.876],target:[-.941,.113,2.946],root:[3.178,5.91,9.677],
    tint:0xff9257,power:744,angle:.376,reach:17,mist:.092,width:1.11},
  {site:87,eye:[-2.349,4.863,21.863],target:[1.631,.082,18.083],root:[-3.331,5.893,22.386],
    tint:0x798bff,power:695,angle:.47,reach:13,mist:.12,width:1.31},
  {site:88,eye:[-11.448,8.319,8.668],target:[-6.816,.216,16.277],root:[-11.981,10.026,8.077],
    tint:0x649dff,power:3724,angle:.303,reach:29,mist:.181,width:2.59},
  {site:88,eye:[10.781,8.413,8.729],target:[7.113,.174,17.813],root:[11.627,10.184,8.338],
    tint:0xff316b,power:3922,angle:.346,reach:30,mist:.176,width:2.491},
  {site:88,eye:[-10.736,10.819,30.638],target:[1.619,.251,24.133],root:[-11.624,11.712,31.727],
    tint:0xff3788,power:5447,angle:.366,reach:38,mist:.167,width:2.913},
  {site:88,eye:[11.139,10.831,31.279],target:[6.217,.171,26.39],root:[11.927,11.869,32.17],
    tint:0x777fff,power:4145,angle:.343,reach:32,mist:.171,width:2.794},
  {site:92,eye:[-6.784,10.397,7.134],target:[1.147,.318,2.063],root:[-7.226,11.061,6.673],
    tint:0x80adff,power:2862,angle:.463,reach:31,mist:.184,width:2.248},
  {site:92,eye:[6.856,8.463,19.987],target:[-2.613,.315,13.868],root:[8.849,9.473,20.113],
    tint:0xff367d,power:3164,angle:.393,reach:30,mist:.211,width:2.373},
  {site:93,eye:[8.693,9.847,15.871],target:[-3.396,-3.876,6.791],root:[10.671,11.083,16.559],
    tint:0x9888ff,power:3782,angle:.357,reach:37,mist:.178,width:2.773},
  {site:94,eye:[-6.769,10.378,11.63],target:[1.997,-.541,4.547],root:[-7.461,11.991,12.33],
    tint:0xb5c9ff,power:2791,angle:.41,reach:26,mist:.14,width:2.151},
  {site:95,eye:[-6.931,10.183,14.881],target:[3.991,-3.716,7.198],root:[-8.178,12.243,15.227],
    tint:0xff78a6,power:3726,angle:.414,reach:37,mist:.182,width:2.68},
  {site:96,eye:[-7.886,8.833,12.829],target:[-1.626,.211,5.46],root:[-9.34,9.574,13.423],
    tint:0xff4791,power:2196,angle:.424,reach:24,mist:.178,width:1.94},
  {site:96,eye:[6.136,10.174,20.928],target:[2.514,.138,14.393],root:[7.139,11.049,21.127],
    tint:0x7baaff,power:2744,angle:.411,reach:31,mist:.159,width:2.36},
  {site:97,eye:[-9.771,13.297,17.751],target:[3.063,-3.163,7.297],root:[-10.227,15.153,18.49],
    tint:0x8b73ff,power:4645,angle:.362,reach:39,mist:.228,width:2.93},
  {site:97,eye:[9.146,13.351,20.232],target:[-1.177,3.247,17.171],root:[9.469,14.673,20.946],
    tint:0xff7b4f,power:3361,angle:.334,reach:34,mist:.196,width:2.18},
  {site:98,eye:[-5.541,11.693,14.039],target:[3.983,.251,4.811],root:[-6.317,13.714,14.067],
    tint:0xff5c37,power:3266,angle:.479,reach:32,mist:.242,width:2.431},
  {site:99,eye:[6.642,8.081,4.672],target:[-2.424,-2.886,.419],root:[9.578,9.341,4.419],
    tint:0x78d4ff,power:2368,angle:.37,reach:27,mist:.217,width:2.141},
  {site:100,eye:[5.544,10.074,8.946],target:[-2.976,.113,2.136],root:[6.368,11.061,8.886],
    tint:0x7dcfff,power:2642,angle:.435,reach:32,mist:.211,width:2.192},
  {site:101,eye:[-5.993,10.531,6.688],target:[1.936,.162,.327],root:[-6.947,12.558,7.127],
    tint:0xff7549,power:2247,angle:.372,reach:29,mist:.171,width:2.316},
  {site:101,eye:[5.976,15.174,22.744],target:[-2.273,3.362,12.069],root:[8.661,16.433,23.697],
    tint:0x4dcdff,power:3297,angle:.418,reach:33,mist:.241,width:2.33},
  {site:102,eye:[-3.219,4.68,7.974],target:[2.555,.147,2.761],root:[-3.957,5.636,8.134],
    tint:0x8ed7ff,power:758,angle:.531,reach:17,mist:.141,width:1.513},
  {site:102,eye:[3.363,4.868,17.688],target:[-2.611,.017,12.137],root:[4.571,5.544,17.361],
    tint:0xff512e,power:942,angle:.536,reach:17,mist:.153,width:1.719},
  {site:102,eye:[-3.481,4.745,27.66],target:[2.263,.254,22.748],root:[-4.117,5.461,27.87],
    tint:0xff8a4a,power:741,angle:.467,reach:16,mist:.12,width:1.411},
  // The two bars on the maintenance bridge point AWAY from arrivals.
  // Each sweeps the outside of a distinct power bay, not the central
  // reflection. This leaves a side shaft instead of two bright heads.
  {site:103,eye:[-16.874,8.479,15.498],target:[-10.163,.197,25.998],root:[-14.791,10.056,14.273],
    tint:0x55cfff,power:5594,angle:.369,reach:39,mist:.183,width:3.167},
  {site:103,eye:[16.659,7.762,15.21],target:[12.473,.124,26.874],root:[14.838,10.238,14.336],
    tint:0xff5121,power:5391,angle:.337,reach:41,mist:.171,width:2.968},
  {site:103,eye:[-14.596,13.591,42.981],target:[2.798,.058,27.599],root:[-23.451,14.936,43.741],
    tint:0xff5b36,power:6889,angle:.412,reach:46,mist:.343,width:3.212},
  {site:103,eye:[12.021,12.577,41.183],target:[-1.532,.271,33.592],root:[23.346,14.308,43.676],
    tint:0x6de5ff,power:4448,angle:.462,reach:39,mist:.251,width:3.049},
  {site:103,eye:[8.291,13.422,52.174],target:[-5.616,.146,41.916],root:[13.211,14.777,55.541],
    tint:0xd1e8ff,power:3387,angle:.438,reach:34,mist:.226,width:2.241},
  // Lift Stack. Rims, gates, carriage lamps and reel filaments are
  // physicals. Only the nearest two of these workshop bars are ever
  // promoted to shadow lamps. Every origin lands on its corridor roof,
  // wall of the engine room, side of a sheave stand, or cross-track.
  {site:37,eye:[-2.537,4.167,14.931],target:[1.718,.211,8.017],root:[-2.737,5.326,15.311],
    tint:0xffac52,power:811,angle:.428,reach:16,mist:.097,width:1.829},
  {site:38,eye:[2.619,4.262,8.441],target:[-2.141,.614,3.694],root:[2.684,5.23,8.622],
    tint:0x85eaff,power:477,angle:.431,reach:14,mist:.064,width:1.467},
  {site:39,eye:[-3.961,7.387,7.117],target:[2.286,.122,2.734],root:[-6.419,10.197,6.693],
    tint:0xffbc68,power:1297,angle:.417,reach:21,mist:.192,width:2.179},
  {site:40,eye:[-7.113,11.218,12.751],target:[3.611,-1.251,6.93],root:[-10.986,12.918,13.982],
    tint:0xff9941,power:3712,angle:.359,reach:37,mist:.342,width:2.312},
  {site:40,eye:[8.211,12.397,20.476],target:[-1.573,6.961,26.597],root:[9.469,13.338,21.317],
    tint:0x92eaff,power:2411,angle:.336,reach:27,mist:.237,width:2.763},
  {site:41,eye:[5.126,8.664,11.031],target:[-1.994,.146,16.937],root:[5.576,11.743,11.327],
    tint:0x89ceff,power:1374,angle:.417,reach:24,mist:.197,width:2.04},
  {site:42,eye:[7.329,12.473,12.871],target:[-3.63,-2.996,6.217],root:[11.12,13.843,14.051],
    tint:0x60d9ff,power:3894,angle:.361,reach:38,mist:.338,width:2.634},
  {site:42,eye:[-8.364,13.638,20.449],target:[2.873,5.672,25.719],root:[-9.619,14.361,21.486],
    tint:0xffb66b,power:2797,angle:.346,reach:33,mist:.258,width:2.319},
  {site:43,eye:[-3.512,4.191,17.787],target:[1.871,.179,11.513],root:[-3.726,5.321,18.106],
    tint:0xffaa53,power:783,angle:.416,reach:18,mist:.152,width:1.572},
  {site:44,eye:[6.173,7.697,6.381],target:[-1.639,.073,12.829],root:[7.213,8.061,6.126],
    tint:0x94ddff,power:2419,angle:.438,reach:24,mist:.152,width:2.126},
  {site:44,eye:[-8.314,9.297,25.956],target:[1.932,.278,15.747],root:[-9.086,10.912,27.165],
    tint:0xff912b,power:3448,angle:.382,reach:36,mist:.23,width:2.774},
  {site:44,eye:[9.743,8.293,26.014],target:[-1.279,.151,21.383],root:[10.229,10.367,27.194],
    tint:0x8ed7ff,power:2798,angle:.369,reach:29,mist:.192,width:2.531},
  {site:44,eye:[-11.194,9.184,33.862],target:[2.938,.225,29.392],root:[-13.714,10.638,34.14],
    tint:0xffcd7f,power:3626,angle:.344,reach:32,mist:.206,width:2.119},
  // Foundry. The two down-comers are actual hot geometry, NOT point
  // discs. Workshop light cuts obliquely across the water and through
  // the smoke from the pot; blue light delineates the cold return.
  {site:56,eye:[2.762,4.826,9.533],target:[-2.06,.373,3.49],root:[3.129,6.316,9.077],
    tint:0xff8a2c,power:897,angle:.414,reach:16,mist:.128,width:1.738},
  {site:57,eye:[-4.017,4.727,13.971],target:[2.591,.093,6.761],root:[-4.417,6.322,13.937],
    tint:0x6ddfff,power:863,angle:.431,reach:17,mist:.124,width:1.873},
  {site:57,eye:[4.423,4.718,25.379],target:[-2.432,.076,19.736],root:[4.827,6.332,25.278],
    tint:0xff9638,power:1199,angle:.414,reach:18,mist:.161,width:1.917},
  {site:58,eye:[-5.967,11.943,17.328],target:[1.353,2.374,8.337],root:[-8.127,13.936,18.106],
    tint:0xff832b,power:2471,angle:.382,reach:28,mist:.213,width:2.143},
  {site:59,eye:[5.077,9.777,7.529],target:[-1.713,.074,3.167],root:[5.901,11.412,7.399],
    tint:0x70daff,power:2117,angle:.417,reach:23,mist:.199,width:2.234},
  {site:60,eye:[-6.842,10.431,3.413],target:[2.644,-1.186,-.774],root:[-7.862,12.622,3.272],
    tint:0xff953c,power:2416,angle:.413,reach:29,mist:.218,width:2.183},
  {site:60,eye:[17.331,10.946,3.806],target:[13.592,.127,10.076],root:[18.762,12.604,3.436],
    tint:0x8cdeff,power:2541,angle:.384,reach:24,mist:.162,width:2.086},
  {site:61,eye:[8.76,9.241,9.136],target:[-3.339,.218,15.018],root:[8.31,11.716,8.947],
    tint:0x66cbff,power:3538,angle:.444,reach:32,mist:.184,width:2.572},
  {site:61,eye:[-10.831,9.374,20.032],target:[-4.432,.154,12.774],root:[-12.718,10.311,19.881],
    tint:0xff9831,power:2919,angle:.391,reach:27,mist:.156,width:2.081},
  {site:61,eye:[-12.144,11.297,32.461],target:[.786,.177,22.691],root:[-12.373,12.218,32.804],
    tint:0xff7d26,power:5948,angle:.356,reach:39,mist:.237,width:3.012},
  {site:61,eye:[12.267,10.679,32.416],target:[-.726,.17,25.781],root:[12.762,12.317,32.762],
    tint:0xff5021,power:5124,angle:.335,reach:37,mist:.238,width:2.886},
  {site:61,eye:[8.537,11.179,38.927],target:[.341,.274,42.874],root:[8.337,14.871,38.481],
    tint:0x7cdcfe,power:2916,angle:.424,reach:28,mist:.165,width:2.193},
  {site:62,eye:[-12.536,8.42,17.994],target:[-2.578,.16,11.573],root:[-14.748,10.438,17.263],
    tint:0x65daff,power:2827,angle:.387,reach:31,mist:.234,width:2.114},
  {site:62,eye:[9.248,10.411,29.716],target:[2.163,.146,18.236],root:[11.974,12.851,32.761],
    tint:0xff7234,power:4197,angle:.391,reach:35,mist:.237,width:2.783},
  {site:63,eye:[-3.287,4.684,14.417],target:[2.586,.321,8.727],root:[-4.194,6.312,14.176],
    tint:0xff8b32,power:947,angle:.401,reach:16,mist:.141,width:1.74},
  {site:64,eye:[-4.279,9.285,13.51],target:[2.163,.164,7.296],root:[-5.318,11.298,13.993],
    tint:0x6fd1ff,power:2196,angle:.412,reach:25,mist:.203,width:2.164},
  {site:65,eye:[8.136,11.886,10.024],target:[-1.027,-1.611,4.318],root:[8.941,14.13,9.117],
    tint:0xff7928,power:3713,angle:.379,reach:35,mist:.247,width:2.523},
  {site:66,eye:[6.177,10.078,16.718],target:[-2.657,.21,9.311],root:[6.821,12.127,16.627],
    tint:0x69daff,power:2779,angle:.443,reach:26,mist:.214,width:2.072},
  {site:67,eye:[5.649,10.387,9.764],target:[-1.614,.991,3.752],root:[6.224,12.271,8.897],
    tint:0xff9238,power:2694,angle:.39,reach:26,mist:.176,width:2.217},
  {site:68,eye:[-5.221,8.687,9.374],target:[2.347,.176,14.529],root:[-6.177,10.413,9.132],
    tint:0x77ceff,power:2248,angle:.437,reach:24,mist:.159,width:2.146},
  {site:69,eye:[-10.887,9.123,18.321],target:[-.892,.317,10.362],root:[-13.68,10.416,18.188],
    tint:0xff9a37,power:3116,angle:.422,reach:30,mist:.239,width:2.134},
  {site:69,eye:[9.726,10.022,27.744],target:[1.213,.041,17.689],root:[11.771,12.738,31.372],
    tint:0x7bd7ff,power:3557,angle:.413,reach:32,mist:.213,width:2.746},
];
export function serviceLights(city:District) {
  return rails.map(r=>{
    const q=city.sections[r.site];
    return {section:q.id,position:at(q,...r.eye),target:at(q,...r.target),rgb:r.tint,power:r.power,angle:r.angle,
      range:r.reach,mist:r.mist,aperture:r.width-.269};
  });
}
function mount(q:Section,r:Rail) {
  const eye=at(q,...r.eye),target=at(q,...r.target),root=at(q,...r.root);
  const dx=target.x-eye.x,dy=target.y-eye.y,dz=target.z-eye.z;
  const pitch=-Math.atan2(dy,Math.hypot(dx,dz)),yaw=Math.atan2(dx,dz);
  const sp=Math.sin(pitch),cp=Math.cos(pitch);
  const f=frame(eye,yaw);
  const point=(x:number,y:number,z:number)=>at(f,x,y*cp-z*sp,-(y*sp+z*cp));
  const pivot=point(0,.162,-.423),joint=point(0,.522,-.423);
  return {eye,f,root,pitch,pivot,joint,point};
}
const p=(v:Vec3):Point=>[v.x,v.y,v.z];
type Link={from:Vec3;to:Vec3;width:number;tint:number};
function suspension(m:ReturnType<typeof mount>) {
  const result:Link[]=[
    {from:m.pivot,to:m.joint,width:.173,tint:iron},
    {from:m.joint,to:m.root,width:.157,tint:steel},
  ];
  const a=m.root,b=m.joint;
  const len=Math.hypot(b.x-a.x,b.z-a.z);
  if(len<3.43)return result;
  // Short wall arms are stiff enough on their own. Over a deep void the
  // root needs an upper tension arm and triangulated web. It also lets
  // the player see what the lamp hangs from through a bright fog bank.
  result[1].width=.231;
  result[1].tint=0x222b34;
  const lifts=Math.ceil(len/1.213);
  const rise=Math.min(len*.143,1.284);
  const node=(i:number,upper:boolean)=>{
    const k=i/lifts;
    return V(a.x+(b.x-a.x)*k,a.y+(b.y-a.y)*k+(upper?rise*(1-.774*k):0),a.z+(b.z-a.z)*k);
  };
  result.push({from:node(0,true),to:node(lifts,true),width:.181,tint:iron});
  for(let i=0;i<=lifts;i++) {
    result.push({from:node(i,false),to:node(i,true),width:i===0?.271:i===lifts?.156:.077,tint:oxide});
    if(i<lifts) result.push({from:node(i,i%2===0),to:node(i+1,i%2!==0),width:.101,tint:iron});
  }
  return result;
}

/** Bolt-on mechanical envelope. All lamps remain out of the ordinary
 * standing band. A high jump, a grapple or a side cast still contacts
 * the inclined cassette, not an oversized axis-aligned envelope. */
export function boltWorklights(city:District) {
  for(const r of rails) {
    const q=city.sections[r.site],m=mount(q,r);
    const shell=city.add(q,'prop',m.point(0,0,-.247),V(r.width,.481,.429),'sign','metal',iron,m.f.yaw);
    shell.obstacle=false;
    const v:number[]=[];
    for(const z of [-.469,-.031]) for(const y of [-.245,.245]) for(const x of pair) {
      const a=m.point(x*r.width*.5,y,z);
      v.push(a.x,a.y,a.z);
    }
    shell.shape='mesh';
    shell.geometry={positions:new Float32Array(v),topCount:0,indices:new Uint32Array([
      0,3,1,0,2,3, 4,5,7,4,7,6, 0,4,6,0,6,2,
      1,3,7,1,7,5, 0,1,5,0,5,4, 2,6,7,2,7,3,
    ])};
    for(const {from,to,width,tint} of suspension(m)) {
      const brace=city.add(q,'prop',to,V(width,width,width),'pipe','metal',tint);
      brace.shape='mesh';brace.geometry=tubeShell([from,to],width*.5);
      brace.obstacle=false;
    }
  }
}

/** A linear, three-cell Fresnel bar. The gasket separates front and
 * rear faces, darkens the endcaps and puts a real sill under the lens.
 * End shoes rotate with incidence; the arm stays fixed to the building. */
export function printWorklights(b:Press,q:Section) {
  for(const r of rails) if(r.site===q.id) {
    const m=mount(q,r),w=r.width;
    b.resetFrame();
    for(const {from,to,width,tint} of suspension(m)) {
      b.coat(tint,Skin.Rust).link(p(from),p(to),width,width,14);
    }
    b.coat(oxide).drum(m.joint.x,m.joint.y,m.joint.z,.13,.184,16,.021);
    b.coat(steel).box(m.root.x,m.root.y,m.root.z,.446,.413,.389,.049);
    b.resetFrame(m.f);
    b.local(0,0,0,0,()=>{
      b.coat(iron,Skin.Rust).box(0,.022,-.323,w-.017,.422,.278,.058);
      b.coat(coal,Skin.Carbon).box(0,0,-.178,w,.478,.189,.039);
      b.coat(zinc).box(0,0,-.096,w-.126,.397,.061,.021);
      b.coat(black,Skin.Rubber).box(0,0,-.062,w-.173,.351,.057,.024);
      const intensity=Math.min(2.544,.91+r.power*.000433);
      b.light(r.tint,intensity).box(0,0,-.022,w-.269,.229,.034,.016);
      for(const d of pair) {
        b.coat(steel).box(0,d*.156,-.036,w-.237,.039,.067,.014);
        b.coat(iron).box(d*(w*.5-.063),0,-.215,.125,.492,.371,.036);
        b.coat(oxide).box(d*(w*.5-.057),.174,-.311,.158,.128,.184,.013);
        b.coat(black,Skin.Rubber).box(d*w*.161,0,-.005,.024,.248,.009,.004);
        b.coat(wax,Skin.Panel).box(d*(w*.5-.082),-.076,-.028,.057,.11,.016,.004);
        b.coat(iron).link([d*.334,.177,-.407],[0,.417,-.419],.058,.055,0,.009);
      }
      if(b.lod) return;
      const n=Math.ceil(w/.162);
      for(let i=0;i<n;i++) {
        const x=(i/(n-1)-.5)*(w-.328);
        b.coat(steel,Skin.Rust).box(x,-.041,-.452,.041,.254,.074,.009);
        b.coat(iron).box(x,.196,-.306,.022,.096,.233,.007);
      }
    },m.pitch);
  }
}
