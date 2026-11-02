import { MathUtils } from 'three';

// Local pivots move independently; SVG outlines and the shared composition scale stay intact.
export function poseLetters(sculpture, settings, height, seconds, still = false) {
  sculpture.children.forEach((letter, index) => {
    const pose = settings.letters[index];
    const phase = (still ? 0 : seconds) * Math.PI * 2 / pose.period + pose.phase;
    const wave = Math.sin(phase);
    const turn = Math.cos(phase * 0.83 + index);
    letter.position.copy(letter.userData.basePosition);
    letter.position.x += pose.offset[0] * height;
    letter.position.y += (pose.offset[1] + wave * settings.floatHeight) * height;
    letter.position.z += (pose.offset[2] + turn * settings.floatDepth) * height;
    if (!letter.userData.manual) letter.rotation.set(
      MathUtils.degToRad(pose.rotation[0] + turn * settings.floatAngle),
      MathUtils.degToRad(pose.rotation[1] + wave * settings.floatAngle),
      MathUtils.degToRad(pose.rotation[2] + wave * settings.floatAngle * 0.45),
    );
    if (!letter.userData.manual) letter.userData.baseQuaternion.copy(letter.quaternion);
    letter.quaternion.copy(letter.userData.baseQuaternion).premultiply(letter.userData.userRotation);
  });
}
