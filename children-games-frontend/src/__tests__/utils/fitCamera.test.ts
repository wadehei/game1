import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { fitCameraDistance } from '@/utils/fitCamera';

/**
 * 3D 场景的取景：相机距离必须随容器宽高比变化。
 * 回归背景——消消乐 3D 写死相机距离，竖屏容器窄，左右两列被裁掉。
 */
const BOX = { x: 5, yMin: -0.9, yMax: 1.2, z: 5 };
const rad = (deg: number): number => (deg * Math.PI) / 180;

const project = (camera: THREE.PerspectiveCamera, dist: number): THREE.Vector3[] => {
  const target = new THREE.Vector3(0, 0, 0.2);
  const back = new THREE.Vector3(0, Math.sin(rad(42)), Math.cos(rad(42)));
  camera.position.copy(target).addScaledVector(back, dist);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  // project() 用的是 matrixWorldInverse，它只在 updateMatrixWorld 时刷新（渲染循环里每帧都会调）
  camera.updateMatrixWorld(true);
  const points: THREE.Vector3[] = [];
  for (const x of [-BOX.x, BOX.x]) {
    for (const y of [BOX.yMin, BOX.yMax]) {
      for (const z of [-BOX.z, BOX.z]) points.push(new THREE.Vector3(x, y, z).project(camera));
    }
  }
  return points;
};

const outside = (points: THREE.Vector3[]): boolean =>
  points.some((p) => Math.abs(p.x) > 1 || Math.abs(p.y) > 1);

describe('fitCameraDistance', () => {
  it.each([0.45, 0.6, 1, 1.7])('宽高比 %s：包围盒整体在画面内', (aspect) => {
    const camera = new THREE.PerspectiveCamera(46, aspect, 0.1, 400);
    const dist = fitCameraDistance(
      THREE,
      camera,
      new THREE.Vector3(0, 0, 0.2),
      new THREE.Vector3(0, Math.sin(rad(42)), Math.cos(rad(42))),
      BOX
    );
    expect(dist).toBeGreaterThan(0);
    expect(outside(project(camera, dist))).toBe(false);
  });

  it('窄容器比宽容器退得更远', () => {
    const back = new THREE.Vector3(0, Math.sin(rad(42)), Math.cos(rad(42)));
    const target = new THREE.Vector3(0, 0, 0.2);
    const narrow = fitCameraDistance(
      THREE,
      new THREE.PerspectiveCamera(46, 0.6, 0.1, 400),
      target,
      back,
      BOX
    );
    const wide = fitCameraDistance(
      THREE,
      new THREE.PerspectiveCamera(46, 1.7, 0.1, 400),
      target,
      back,
      BOX
    );
    expect(narrow).toBeGreaterThan(wide);
  });

  it('求得的距离确实是最小的：再靠近一成就有角点出画', () => {
    const camera = new THREE.PerspectiveCamera(46, 0.6, 0.1, 400);
    const dist = fitCameraDistance(
      THREE,
      camera,
      new THREE.Vector3(0, 0, 0.2),
      new THREE.Vector3(0, Math.sin(rad(42)), Math.cos(rad(42))),
      BOX
    );
    expect(outside(project(camera, dist * 0.9))).toBe(true);
  });

  it('不改动传入的相机与向量', () => {
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
    const target = new THREE.Vector3(1, 2, 3);
    const back = new THREE.Vector3(0, 0.5, 0.866);
    fitCameraDistance(THREE, camera, target, back, BOX);
    expect(camera.position.toArray()).toEqual([0, 0, 0]);
    expect(target.toArray()).toEqual([1, 2, 3]);
    expect(back.toArray()).toEqual([0, 0.5, 0.866]);
  });
});
