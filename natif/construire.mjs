// Assemble le moteur natif : shaders (glslc), rendu (C++ -> maxy_rendu.dll), cœur (Rust -> maxy-natif.exe).
//   node natif/construire.mjs            tout construire
//   node natif/construire.mjs --tests    et lancer les tests du cœur
// Outils : Rust (cible gnullvm), le SDK Vulkan (glslc) et LLVM-MinGW. Aucun droit d'administrateur n'est nécessaire. Voir natif/README.md.
import { execFileSync, spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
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
const SPV = path.join(SORTIE, 'shaders_spv.h'); if (!fs.existsSync(SPV) || fs.readFileSync(SPV, 'utf8') !== entete) fs.writeFileSync(SPV, entete); fini('Shaders', t);

// Le rendu et les tests du cœur ne dépendent pas l'un de l'autre : ils avancent ensemble. Le rendu n'est refait que si un de ses fichiers a changé.
const pendant = (nom, exe, args, cwd = ICI) => new Promise((ok, non) => { const t = Date.now(); spawn(exe, args, { cwd, env, stdio: 'inherit' }).on('error', non).on('close', c => c ? non(new Error(`${nom} : échec (${c})`)) : (fini(nom, t), ok())); });
const DLL = path.join(SORTIE, 'maxy_rendu.dll'), IMPORT = path.join(SORTIE, 'libmaxy_rendu.dll.a'), sources = ['construire.mjs', 'rendu/rendu.cpp', 'rendu/tiers/stb_image.h', 'include/maxy_rendu.h', 'sortie/shaders_spv.h'].map(f => fs.statSync(path.join(ICI, f)).mtimeMs), ajour = fs.existsSync(DLL) && fs.existsSync(IMPORT) && fs.statSync(DLL).mtimeMs > Math.max(...sources);
const cible = ['+stable-x86_64-pc-windows-gnullvm'], COEUR = path.join(ICI, 'coeur'), taches = [];
if (!ajour) taches.push(pendant('Rendu C++', path.join(LLVM, 'clang++.exe'), ['-std=c++20', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-missing-field-initializers', '-Wno-cast-function-type-mismatch', '-Wno-misleading-indentation', '-fno-exceptions', '-fno-rtti', '-shared', '-static', '-I', SORTIE, '-I', path.join(SDK, 'Include'), path.join('rendu', 'rendu.cpp'), '-o', DLL, '-Wl,--out-implib,' + IMPORT, '-luser32', '-lgdi32']));
if (process.argv.includes('--tests')) taches.push(pendant('Tests du cœur', CARGO, [...cible, 'test', '--lib', '-q'], COEUR));
for (const r of await Promise.allSettled(taches)) if (r.status === 'rejected') { console.error(r.reason.message); process.exitCode = 1; } if (process.exitCode) process.exit();
await pendant('Cœur Rust', CARGO, [...cible, 'build', '--release', '-q'], COEUR); fs.copyFileSync(path.join(COEUR, 'target', 'release', 'maxy-natif.exe'), path.join(SORTIE, 'maxy-natif.exe'));
// --livrer : copie les deux fichiers que l'application embarque (natif/livre, enregistrés dans Git car GitHub n'a pas ces outils pour construire).
if (process.argv.includes('--livrer')) { fs.mkdirSync(path.join(ICI, 'livre'), { recursive: true }); for (const f of ['maxy_rendu.dll', 'maxy-natif.exe']) fs.copyFileSync(path.join(SORTIE, f), path.join(ICI, 'livre', f)); }
for (const f of ['maxy_rendu.dll', 'maxy-natif.exe']) console.log(`${f} : ${(fs.statSync(path.join(SORTIE, f)).size / 1024).toFixed(0)} Ko`);
