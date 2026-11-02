import { MathUtils, Quaternion, Raycaster, Vector2, Vector3 } from 'three';

export function bindLetterInput(element, camera, sculpture, settings, enabled, onChange) {
  const events = new AbortController();
  const options = {signal: events.signal};
  const raycaster = new Raycaster();
  const point = new Vector2();
  const delta = new Quaternion();
  const xAxis = new Vector3(1, 0, 0);
  const yAxis = new Vector3(0, 1, 0);
  let selected = 0;
  let drag = null;
  const label = () => element.setAttribute('aria-label', `FREN 3D sculpture. ${'FREN'[selected]} selected. Drag a letter to rotate. Keys 1 to 4 select; arrows rotate; Home resets.`);
  label();
  const pick = (event) => {
    const rect = element.getBoundingClientRect();
    point.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    sculpture.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    raycaster.setFromCamera(point, camera);
    return raycaster.intersectObjects(sculpture.children, false)[0]?.object;
  };
  const rotate = (letter, x, y) => {
    letter.userData.manual = true;
    letter.userData.userRotation.premultiply(delta.setFromAxisAngle(yAxis, x));
    letter.userData.userRotation.premultiply(delta.setFromAxisAngle(xAxis, y)).normalize();
    onChange();
  };
  const cancel = () => {
    const captured = drag;
    drag = null;
    if (captured && element.hasPointerCapture(captured.id)) element.releasePointerCapture(captured.id);
    element.style.cursor = '';
  };
  element.addEventListener('pointerdown', (event) => {
    if (!enabled() || event.pointerType === 'touch' || event.button !== 0) return;
    const letter = pick(event);
    if (!letter) return;
    selected = sculpture.children.indexOf(letter);
    label();
    letter.userData.manual = true;
    drag = {id: event.pointerId, letter, x: event.clientX, y: event.clientY};
    element.setPointerCapture(event.pointerId);
    element.focus({preventScroll: true});
    element.style.cursor = 'grabbing';
    event.preventDefault();
  }, options);
  element.addEventListener('pointermove', (event) => {
    if (!enabled() || event.pointerType === 'touch') return;
    if (drag && event.pointerId === drag.id) {
      const radians = Math.PI * 2 * settings.turnsPerWidth / element.clientWidth;
      rotate(drag.letter, (event.clientX - drag.x) * radians, (event.clientY - drag.y) * radians);
      drag.x = event.clientX; drag.y = event.clientY;
    } else element.style.cursor = pick(event) ? 'grab' : '';
  }, {...options, passive: true});
  element.addEventListener('pointerup', cancel, options);
  element.addEventListener('pointercancel', cancel, options);
  element.addEventListener('lostpointercapture', cancel, options);
  element.addEventListener('pointerleave', () => {if (!drag) element.style.cursor = '';}, options);
  window.addEventListener('blur', cancel, options);
  element.addEventListener('keydown', (event) => {
    if (!enabled()) return;
    if (/^[1-4]$/.test(event.key)) {selected = Number(event.key) - 1; label(); return;}
    const letter = sculpture.children[selected];
    const step = MathUtils.degToRad(settings.keyboardStep);
    if (event.key === 'Home') {
      letter.userData.userRotation.identity(); letter.userData.manual = false; onChange();
    } else if (event.key === 'ArrowLeft') rotate(letter, -step, 0);
    else if (event.key === 'ArrowRight') rotate(letter, step, 0);
    else if (event.key === 'ArrowUp') rotate(letter, 0, -step);
    else if (event.key === 'ArrowDown') rotate(letter, 0, step);
    else if (event.key === 'Escape') cancel();
    else return;
    event.preventDefault();
  }, options);
  return {cancel, dispose() {cancel(); events.abort();}};
}
