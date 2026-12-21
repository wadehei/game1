/**
 * 求让包围盒的 8 个角点刚好落进视野的最小相机距离（二分求解），再留 3% 的边。
 *
 * 相机从 target 沿 back 方向后退、朝 target 看。容器越窄（竖屏）需要的距离越远——
 * 所以 3D 场景在窄屏上不会被裁掉两侧；写死相机距离正是出这个问题的原因。
 * back 可以是任意方向（拖拽转到的斜视角也算得准）；相机保持水平、不滚转。
 */
import type { ThreeRuntime } from '@/utils/threeRuntime';

type THREE = ThreeRuntime;

export interface FitBox {
  /** 左右半宽 */
  x: number;
  yMin: number;
  yMax: number;
  /** 前后半深 */
  z: number;
}

export function fitCameraDistance(
  THREE: THREE,
  camera: import('three').PerspectiveCamera,
  target: import('three').Vector3,
  back: import('three').Vector3,
  box: FitBox
): number {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;
  // 视线朝前，相机的右/上方向由它推出（以世界竖直方向为「上」，与 lookAt 的默认姿态一致）
  const forward = back.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();

  const corners: import('three').Vector3[] = [];
  for (const x of [-box.x, box.x]) {
    for (const y of [box.yMin, box.yMax]) {
      for (const z of [-box.z, box.z]) {
        corners.push(new THREE.Vector3(x, y, z));
      }
    }
  }

  const fits = (dist: number): boolean => {
    const eye = target.clone().addScaledVector(back, dist);
    for (const corner of corners) {
      // Vector3 的 sub 是原地修改，这里必须 clone，否则下一轮二分的角点就错了
      const toCorner = corner.clone().sub(eye);
      const depth = toCorner.dot(forward);
      if (depth <= 0.1) return false;
      if (Math.abs(toCorner.dot(right)) > tanH * depth) return false;
      if (Math.abs(toCorner.dot(up)) > tanV * depth) return false;
    }
    return true;
  };

  let low = 1;
  let high = 240;
  for (let i = 0; i < 26; i += 1) {
    const mid = (low + high) / 2;
    if (fits(mid)) high = mid;
    else low = mid;
  }
  // 再留 3% 的边，贴边不好看
  return high * 1.03;
}
