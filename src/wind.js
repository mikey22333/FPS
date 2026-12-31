// At 1.2 the maximum leaf displacement still fits the storm culling bounds.
const BREEZE_SCALE = 1.2;

// Shared by the foliage and airborne particles. The render clock stops on pause.
export const wind = {
  time: { value: 0 },
  storm: { value: false },
  strength: { value: BREEZE_SCALE * .68 },
  drift: { value: 0 },

  update(t, rain, dt = 0) {
    this.time.value = t;
    this.storm.value = !!rain;
    if (rain) {
      this.strength.value = 2.4;
      this.drift.value = 0;
      return;
    }
    // Overlapping swells leave a light current even during a lull. Integrate
    // the speed so a change in wind never jumps particles across the camera.
    this.strength.value = BREEZE_SCALE * (.68 + .22 * Math.sin(t * .52) + .10 * Math.sin(t * 1.17 + 1.1));
    this.drift.value += this.strength.value * dt;
  },
};
