import * as THREE from './vendor/three/three.module.min.js';

export function createDepthRenderer(doc) {
  // WebKit may send a restore event even after context creation failed.
  // Don't attach Three's restore handler to an uninitialized renderer.
  const canvas = doc.createElement('canvas');
  const options = {alpha:true, antialias:true, powerPreference:'low-power', preserveDrawingBuffer:true};
  const context = canvas.getContext('webgl2', options);
  if (!context || context.isContextLost()) throw new Error('WebGL unavailable');
  return new THREE.WebGLRenderer({...options, canvas, context});
}
