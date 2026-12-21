// Dossier prêt pour Steam : un contenu par système, les scripts SteamPipe et un lanceur d'envoi. Le mot de passe Steam n'est demandé que par SteamCMD.
'use strict';
const q = s => `"${String(s).replace(/["\\]/g, ' ')}"`;
/** depots : [{ os: 'windows'|'linux'|'macos', id }] */
function steamFiles(game, appid, depots, fr = true) {
  const out = {}, account = fr ? 'Nom du compte Steam (celui de Steamworks) : ' : 'Steam account name (the Steamworks one): ', wiki = 'https://developer.valvesoftware.com/wiki/SteamCMD', os = { windows: 'Windows', linux: 'Linux', macos: 'macOS' };
  out['scripts/app_build.vdf'] = `"AppBuild"\n{\n\t"AppID" "${appid}"\n\t"Desc" ${q(`${game.name} ${game.version}`)}\n\t"ContentRoot" "../contenu/"\n\t"BuildOutput" "../journal/"\n\t"Depots"\n\t{\n${depots.map(d => `\t\t"${d.id}"\n\t\t{\n\t\t\t"FileMapping"\n\t\t\t{\n\t\t\t\t"LocalPath" "${d.os}/*"\n\t\t\t\t"DepotPath" "."\n\t\t\t\t"Recursive" "1"\n\t\t\t}\n\t\t}`).join('\n')}\n\t}\n}\n`;
  out['Envoyer.bat'] = ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"', 'set "S=steamcmd"', 'if exist "%~dp0steamcmd\\steamcmd.exe" set "S=%~dp0steamcmd\\steamcmd.exe"', 'where "%S%" >nul 2>nul || if not exist "%S%" (', `  echo ${fr ? 'SteamCMD est introuvable. Telecharge-le :' : 'SteamCMD was not found. Download it:'} ${wiki}`, `  echo ${fr ? 'Decompresse-le dans le dossier "steamcmd", a cote de ce fichier, puis relance.' : 'Unzip it in the "steamcmd" folder, next to this file, then run again.'}`, '  pause & exit /b 1', ')', 'set /p U=' + account, '"%S%" +login "%U%" +run_app_build "%~dp0scripts\\app_build.vdf" +quit', 'pause', ''].join('\r\n');
  out['envoyer.sh'] = `#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nS=steamcmd; [ -x steamcmd/steamcmd.sh ] && S=./steamcmd/steamcmd.sh\nif ! command -v "$S" >/dev/null; then echo "${fr ? `SteamCMD est introuvable : ${wiki} (à décompresser dans le dossier steamcmd)` : `SteamCMD was not found: ${wiki} (unzip it in the steamcmd folder)`}"; exit 1; fi\nprintf "${account}"; read -r U\n"$S" +login "$U" +run_app_build "$PWD/scripts/app_build.vdf" +quit\n`;
  if (!fr) out['README.txt'] = [`${game.name} ${game.version} for Steam (application ${appid})`, '',
    '1. In Steamworks, your application page > SteamPipe > Depots: create these depots if they do not exist.', ...depots.map(d => `   - ${d.id}: ${os[d.os]}${d.os === 'linux' ? ' + SteamOS' : ''}`),
    '2. Installation > General > Launch Options: give the program of each system.', ...depots.map(d => `   - ${os[d.os]}: ${d.exe}`),
    '3. Publish these changes in Steamworks.', '4. Run Envoyer.bat (Windows) or envoyer.sh (macOS, Linux). SteamCMD asks for your password and your Steam Guard code: they never go through MaxyEngine.',
    '5. In Steamworks > Builds, choose the version you sent and set it live on the "default" branch when you are ready.', ''].join('\r\n');
  else out['LISEZ-MOI.txt'] = [`${game.name} ${game.version} pour Steam (application ${appid})`, '',
    '1. Dans Steamworks, page de ton application > SteamPipe > Dépôts : crée ces dépôts s\'ils n\'existent pas.', ...depots.map(d => `   - ${d.id} : ${os[d.os]}${d.os === 'linux' ? ' + SteamOS' : ''}`),
    '2. Installation > Général > Options de lancement : indique le programme de chaque système.', ...depots.map(d => `   - ${os[d.os]} : ${d.exe}`),
    '3. Publie ces changements dans Steamworks.', '4. Lance Envoyer.bat (Windows) ou envoyer.sh (macOS, Linux). SteamCMD demande ton mot de passe et ton code Steam Guard : ils ne passent jamais par MaxyEngine.',
    '5. Dans Steamworks > Builds, choisis la version envoyée et mets-la sur la branche « default » quand tu es prêt.', ''].join('\r\n');
  return out;
}
module.exports = { steamFiles };
