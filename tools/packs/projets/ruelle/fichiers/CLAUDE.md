# Consignes pour un assistant IA

Ce dossier est un projet de jeu MaxyEngine. Lis MAXYCODE.md avant d'écrire du code : c'est le guide complet du moteur.

- Langage conseillé : Rattle (scripts/*.rt), dont les erreurs sont renvoyées avec leur ligne avant le lancement.
- Si le serveur MCP « maxyengine » est disponible : create_script, check_script jusqu'à zéro erreur, run_game pour lire la console, screenshot pour voir le résultat.
- Les scènes (scenes/*.scene) sont du JSON : préfère add_object et update_object à une modification à la main.
- Les fichiers modifiés sont rechargés tout seuls dans MaxyEngine.
