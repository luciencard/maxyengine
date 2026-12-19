// Ombres en cascade : le soleil dessine deux images d'ombre, 30 m autour du joueur (aussi fine que d'habitude) et 120 m (pour le lointain).
// Réglage de la scène : environment.sun.cascades. Les deux ont le même centre : le shader passe de l'une à l'autre par un simple calcul, sans rien changer aux matières.
import * as THREE from 'three';

const NEAR = 30, FAR = 120, FRONT = -240, BACK = 400, SIGN = 4096;      // SIGN : valeur de « radius » (inutilisée par ce type d'ombre) qui indique au shader que l'image est double
const K = FAR / NEAR, plain = 'shadowCoord.z += shadowBias;';
const chunk = THREE.ShaderChunk.shadowmap_pars_fragment, at = chunk.indexOf(plain, chunk.indexOf('float getShadow('));
const ready = at > 0;
if (ready) THREE.ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, at) + `if ( shadowRadius > ${SIGN - 1}.0 ) {
		if ( shadowCoord.x < 0.0 || shadowCoord.x > 1.0 || shadowCoord.y < 0.0 || shadowCoord.y > 1.0 ) return 1.0;
		vec2 mxP = abs( shadowCoord.xy - 0.5 ); vec2 mxM = vec2( 2.0 ) / shadowMapSize;
		if ( max( mxP.x, mxP.y ) < ${(0.5 / K).toFixed(6)} - mxM.x ) { shadowCoord.xy = ( shadowCoord.xy - 0.5 ) * ${K.toFixed(1)} + 0.5; shadowCoord.x *= 0.5; shadowCoord.z += shadowBias; }
		else { shadowCoord.xy = clamp( shadowCoord.xy, mxM, 1.0 - mxM ); shadowCoord.x = shadowCoord.x * 0.5 + 0.5; shadowCoord.z += shadowBias * 3.0; }
		shadowMapSize.x *= 2.0;
	} else ` + chunk.slice(at);

const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
/** Active ou coupe les cascades du soleil. */
export function setCascades(light, on) {
  const s = light.shadow, was = !!s.userData_cascades; on = !!on && ready;
  if (on === was) return;
  s.userData_cascades = on; if (s.map) { s.map.dispose(); s.map = null; }
  if (!on) { delete s.updateMatrices; s._viewportCount = 1; s._frameExtents.set(1, 1); s._viewports = [new THREE.Vector4(0, 0, 1, 1)]; s.radius = 1; s.bias = -0.0004; Object.assign(s.camera, { left: -NEAR, right: NEAR, top: NEAR, bottom: -NEAR, near: 0.5, far: 200 }); s.camera.updateProjectionMatrix(); return; }
  s._viewportCount = 2; s._frameExtents.set(2, 1); s._viewports = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1)];
  s.radius = SIGN; s.mapSize.set(4096, 4096); s.normalBias = 0.03; s.bias = -0.0004 * 199.5 / (BACK - FRONT);
  // Une caméra par image : avec une seule, three.js garde la projection de la première pour dessiner la seconde
  const cameras = [s.camera.clone(), s.camera.clone()];
  s.updateMatrices = function (l, view) {
    const c = this.camera = cameras[view], r = view ? FAR : NEAR, step = 2 * FAR / this.mapSize.x;
    Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: FRONT, far: BACK }); c.updateProjectionMatrix();
    // Position alignée sur les points de l'image d'ombre : les bords ne tremblent pas quand le joueur avance
    _p.setFromMatrixPosition(l.matrixWorld); _t.setFromMatrixPosition(l.target.matrixWorld);
    c.position.copy(_p); c.lookAt(_t); c.updateMatrix(); _m.extractRotation(c.matrix).extractBasis(_x, _y, _z);
    const a = _p.dot(_x), b = _p.dot(_y); c.position.addScaledVector(_x, Math.round(a / step) * step - a).addScaledVector(_y, Math.round(b / step) * step - b);
    c.updateMatrixWorld(); _m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this._frustum.setFromProjectionMatrix(_m);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(_m);
  };
}
