/** A value object, not an event source. Injections, pad input and keyboard
 * controls resolve to the same values before the fixed-step simulation. */
export class Controls {
  forward=0;
  strafe=0;
  yaw=0;
  pitch=0;
  crouch=false;
  grapple=false;
  dash=false;
  attacking=false;
  jumpPressed=false;
  dashPressed=false;
  dashReleased=false;
  grapplePressed=false;
  grappleReleased=false;
  attackPressed=false;
  thrustPressed=false;
  parryPressed=false;
  inspectPressed=false;
  retry=false;
  clearEdges():void {
    this.yaw=this.pitch=0;
    this.jumpPressed=this.dashPressed=this.dashReleased=false;
    this.grapplePressed=this.grappleReleased=false;
    this.attackPressed=this.thrustPressed=this.parryPressed=false;
    this.inspectPressed=this.retry=false;
  }
  clear():void {
    this.forward=this.strafe=0;
    this.crouch=this.grapple=this.dash=this.attacking=false;
    this.clearEdges();
  }
}
