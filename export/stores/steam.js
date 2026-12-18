// Dossier prêt pour Steam : un contenu par système, les scripts SteamPipe et un lanceur d'envoi. Le mot de passe Steam n'est demandé que par SteamCMD.
'use strict';
const q = s => `"${String(s).replace(/["\\]/g, ' ')}"`;
/** depots : [{ os: 'windows'|'linux'|'macos', id }] */
function steamFiles(game, appid, depots) {
  const out = {};
  out['scripts/app_build.vdf'] = `"AppBuild"\n{\n\t"AppID" "${appid}"\n\t"Desc" ${q(`${game.name} ${game.version}`)}\n\t"ContentRoot" "../contenu/"\n\t"BuildOutput" "../journal/"\n\t"Depots"\n\t{\n${depots.map(d => `\t\t"${d.id}"\n\t\t{\n\t\t\t"FileMapping"\n\t\t\t{\n\t\t\t\t"LocalPath" "${d.os}/*"\n\t\t\t\t"DepotPath" "."\n\t\t\t\t"Recursive" "1"\n\t\t\t}\n\t\t}`).join('\n')}\n\t}\n}\n`;
  out['Envoyer.bat'] = ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"', 'set "S=steamcmd"', 'if exist "%~dp0steamcmd\\steamcmd.exe" set "S=%~dp0steamcmd\\steamcmd.exe"', 'where "%S%" >nul 2>nul || if not exist "%S%" (', '  echo SteamCMD est introuvable. Telecharge-le : https://developer.valvesoftware.com/wiki/SteamCMD', '  echo Decompresse-le dans le dossier "steamcmd", a cote de ce fichier, puis relance.', '  pause & exit /b 1', ')', 'set /p U=Nom du compte Steam (celui de Steamworks) : ', '"%S%" +login "%U%" +run_app_build "%~dp0scripts\\app_build.vdf" +quit', 'pause', ''].join('\r\n');
  out['envoyer.sh'] = `#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nS=steamcmd; [ -x steamcmd/steamcmd.sh ] && S=./steamcmd/steamcmd.sh\nif ! command -v "$S" >/dev/null; then echo "SteamCMD est introuvable : https://developer.valvesoftware.com/wiki/SteamCMD (à décompresser dans le dossier steamcmd)"; exit 1; fi\nprintf "Nom du compte Steam (celui de Steamworks) : "; read -r U\n"$S" +login "$U" +run_app_build "$PWD/scripts/app_build.vdf" +quit\n`;
  out['LISEZ-MOI.txt'] = [`${game.name} ${game.version} pour Steam (application ${appid})`, '',
    '1. Dans Steamworks, page de ton application > SteamPipe > Dépôts : crée ces dépôts s\'ils n\'existent pas.', ...depots.map(d => `   - ${d.id} : ${{ windows: 'Windows', linux: 'Linux + SteamOS', macos: 'macOS' }[d.os]}`),
    '2. Installation > Général > Options de lancement : indique le programme de chaque système.', ...depots.map(d => `   - ${{ windows: 'Windows', linux: 'Linux', macos: 'macOS' }[d.os]} : ${d.exe}`),
    '3. Publie ces changements dans Steamworks.', '4. Lance Envoyer.bat (Windows) ou envoyer.sh (macOS, Linux). SteamCMD demande ton mot de passe et ton code Steam Guard : ils ne passent jamais par MaxyStudio.',
    '5. Dans Steamworks > Builds, choisis la version envoyée et mets-la sur la branche « default » quand tu es prêt.', ''].join('\r\n');
  return out;
}
module.exports = { steamFiles };
