// Assemble le moteur natif : shaders (glslc), rendu (C++ -> maxy_rendu.dll), cœur (Rust -> maxy-natif.exe).
//   node natif/construire.mjs            tout construire
//   node natif/construire.mjs --tests    et lancer les tests du cœur
// Outils : Rust (cible gnullvm), le SDK Vulkan (glslc) et LLVM-MinGW. Aucun droit d'administrateur n'est nécessaire. Voir natif/README.md.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url)), SORTIE = path.join(ICI, 'sortie'), LLVM = process.env.MAXY_LLVM || path.join(ICI, '..', '..', 'outils-natif', 'llvm-mingw', 'bin'), SDK = process.env.VULKAN_SDK, CARGO = path.join(os.homedir(), '.cargo', 'bin', 'cargo.exe');
for (const [quoi, f] of [['LLVM-MinGW', path.join(LLVM, 'clang++.exe')], ['le SDK Vulkan', path.join(SDK || '', 'Bin', 'glslc.exe')], ['Rust', CARGO]]) if (!fs.existsSync(f)) { console.error(`Il manque ${quoi} : ${f}`); process.exit(1); }
const env = { ...process.env, PATH: LLVM + path.delimiter + process.env.PATH, RUSTFLAGS: `-L native=${SORTIE} -C target-cpu=x86-64-v2`, CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER: path.join(LLVM, 'x86_64-w64-mingw32-clang.exe') };
const lance = (exe, args, cwd = ICI) => execFileSync(exe, args, { cwd, env, stdio: 'inherit' }), fini = (nom, t) => console.log(`${nom} : ${((Date.now() - t) / 1000).toFixed(1)} s`);
fs.mkdirSync(SORTIE, { recursive: true });

let t = Date.now(); const dossier = path.join(ICI, 'rendu', 'shaders'); let entete = '// Fabriqué par construire.mjs : ne pas modifier.\n#pragma once\n#include <cstdint>\n';
for (const f of fs.readdirSync(dossier).filter(x => /\.(vert|frag|comp)$/.test(x))) {
  const spv = path.join(SORTIE, f + '.spv'); lance(path.join(SDK, 'Bin', 'glslc.exe'), ['--target-env=vulkan1.3', '-O', path.join(dossier, f), '-o', spv]);
  const b = fs.readFileSync(spv), mots = []; for (let i = 0; i < b.length; i += 4) mots.push('0x' + b.readUInt32LE(i).toString(16)); entete += `static const uint32_t spv_${f.replace('.', '_')}[] = {${mots.join(',')}};\n`;
}
fs.writeFileSync(path.join(SORTIE, 'shaders_spv.h'), entete); fini('Shaders', t);

t = Date.now(); lance(path.join(LLVM, 'clang++.exe'), ['-std=c++20', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-missing-field-initializers', '-Wno-cast-function-type-mismatch', '-Wno-misleading-indentation', '-fno-exceptions', '-fno-rtti', '-shared', '-static', '-I', SORTIE, '-I', path.join(SDK, 'Include'), path.join('rendu', 'rendu.cpp'), '-o', path.join(SORTIE, 'maxy_rendu.dll'), '-Wl,--out-implib,' + path.join(SORTIE, 'libmaxy_rendu.dll.a'), '-luser32', '-lgdi32']); fini('Rendu C++', t);
const cible = ['+stable-x86_64-pc-windows-gnullvm'];
if (process.argv.includes('--tests')) { t = Date.now(); lance(CARGO, [...cible, 'test', '--lib', '-q'], path.join(ICI, 'coeur')); fini('Tests du cœur', t); }
t = Date.now(); lance(CARGO, [...cible, 'build', '--release', '-q'], path.join(ICI, 'coeur')); fs.copyFileSync(path.join(ICI, 'coeur', 'target', 'release', 'maxy-natif.exe'), path.join(SORTIE, 'maxy-natif.exe')); fini('Cœur Rust', t);
for (const f of ['maxy_rendu.dll', 'maxy-natif.exe']) console.log(`${f} : ${(fs.statSync(path.join(SORTIE, f)).size / 1024).toFixed(0)} Ko`);
