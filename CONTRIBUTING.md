# Contribuer à MaxyEngine

Merci de vouloir aider ! Pas besoin de savoir programmer : un bug bien décrit, une traduction ou un tutoriel comptent autant que du code.

## Signaler un bug

[Ouvre un ticket](https://github.com/luciencard/maxyengine/issues) avec la version de MaxyEngine (menu Aide, À propos), ton système, ce que tu as fait, ce que tu attendais et ce qui s'est passé. Une capture ou un projet `.maxycode` aide beaucoup.

## Améliorer le code

```
git clone https://github.com/luciencard/maxyengine
cd maxyengine
npm install
npm start
```

Tests rapides : `node --test tools/test-export.mjs`, `node tools/test-2d.mjs`, et les autres `tools/test-*.mjs`. Le moteur natif a les siens : `node natif/construire.mjs --tests`.

- Une demande de fusion par sujet, avec ce que tu as testé.
- Pour une grosse idée, ouvre d'abord un ticket : on en parle avant que tu y passes des heures.
- Une affirmation de vitesse vient avec une mesure (`npm run banc`).
- N'ajoute pas de dépendance sous GPL ou AGPL. Toute nouvelle dépendance s'ajoute à `LICENCES-TIERS.md`.

## Traduire

Les textes sont dans `tools/langues/`. Une ligne par texte : `numéro|traduction`. Corrige ta langue, puis lance `node tools/langues/construire.mjs`.

## Licence

En proposant du code, tu acceptes qu'il soit publié sous la licence MIT du projet, et tu confirmes que tu as le droit de le donner.

## Entre nous

On reste polis, on aide les débutants et on critique le code, jamais les personnes. Les messages insultants sont retirés.

---

**English:** bug reports, translations, tutorials and code are welcome, in French or English. Contributions are published under the MIT license.
