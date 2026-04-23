import { Canvas } from '@react-three/fiber'
import { OrbitControls, useGLTF, Environment, GizmoHelper, GizmoViewport } from '@react-three/drei'
import { Suspense } from 'react'

function PcbModel() {
  const { scene } = useGLTF('/model.glb')
  return <primitive object={scene} />
}

function LoadingFallback() {
  return (
    <mesh>
      <boxGeometry args={[2, 2, 2]} />
      <meshStandardMaterial color="gray" wireframe />
    </mesh>
  )
}

export default function App() {
  return (
    <div style={{ width: '100vw', height: '100vh', background: '#1a1a2e' }}>
      <Canvas camera={{ position: [0, 50, 100], fov: 45 }}>
        <Suspense fallback={<LoadingFallback />}>
          <ambientLight intensity={0.5} />
          <directionalLight position={[100, 100, 50]} intensity={1} />
          <PcbModel />
          <OrbitControls />
          <Environment preset="city" background={false} />
          <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
            <GizmoViewport />
          </GizmoHelper>
        </Suspense>
      </Canvas>
    </div>
  )
}
