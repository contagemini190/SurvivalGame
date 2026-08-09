const fs = require('fs');
const files = [
  "C:/Users/PC/Zombie Apocalypse Kit - March 2024-20260728T022431Z-1-001/Zombie Apocalypse Kit - March 2024/Characters/glTF/Zombie_Basic.gltf",
  "C:/Users/PC/Zombie Apocalypse Kit - March 2024-20260728T022431Z-1-001/Zombie Apocalypse Kit - March 2024/Characters/glTF/Zombie_Chubby.gltf",
  "C:/Users/PC/Zombie Apocalypse Kit - March 2024-20260728T022431Z-1-001/Zombie Apocalypse Kit - March 2024/Characters/glTF/Zombie_Ribcage.gltf",
  "C:/Users/PC/Zombie Apocalypse Kit - March 2024-20260728T022431Z-1-001/Zombie Apocalypse Kit - March 2024/Characters/glTF/Zombie_Arm.gltf",
];
for (const f of dir) {
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    console.log("=====", f.split('/').pop());
    console.log("  meshes:", (j.meshes||[]).length, "| nodes:", (j.nodes||[]).length);
    if (j.animations && j.animations.length) console.log("  ANIMATIONS:", j.animations.map(a=>a.name).join(", "));
    else console.log("  animacoes: NENHUMA");
    if (j.images) console.log("  images:", j.images.map(i=>i.uri).join(", "));
    if (j.buffers) console.log("  buffers:", j.buffers.map(b=>b.uri||"(embutido)").join(", "));
  } catch(e) { console.log(f, "ERRO", e.message); }
}
