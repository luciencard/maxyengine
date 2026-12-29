# 1. Finir un jeu de plateforme

Modèle : **Jeu de plateforme** · Langage : MaxyCode · 10 minutes · Vérifié avec MaxyEngine 4.1

Le modèle a un héros, cinq pièces et un drapeau. Mais on gagne même sans ramasser les pièces ! On va corriger ça et ajouter un chronomètre.

## 1. Créer le projet

Sur l'écran d'accueil : **Nouveau projet**, puis **Jeu de plateforme**. Appuie sur Lecture (`Ctrl` + `P`) pour l'essayer : flèches pour bouger, espace pour sauter.

## 2. Exiger les cinq pièces

Dans le panneau Projet, ouvre `scripts/Drapeau.mc` et remplace tout par :

```mc scripts/Drapeau.mc
when app run
reset timer
forever
    wait until <touching (Héros v)?>
    if <(pièces) = (5)> then
        say (join [Gagné en ] (join (round (timer)) [ secondes !]))
        stop [this script v]
    else
        say (join (pièces) [ / 5 : il en manque !]) for (2) seconds
    end
end
```

- `pièces` est une variable : chaque pièce ramassée lui ajoute 1 (regarde `scripts/Pièce.mc`).
- `forever` recommence sans fin. Sans lui, le drapeau ne vérifierait qu'une seule fois.
- `timer` compte les secondes depuis `reset timer`.

## 3. Essayer

Lance le jeu et cours au drapeau sans rien ramasser : il te dit combien il en manque. Reviens avec les cinq : tu as gagné, avec ton temps.

## Pour aller plus loin

- Dans `scripts/Héros.mc`, cherche `change [vy v] by (-0.8)` : c'est la gravité. Essaie `-0.5`, comme sur la Lune.
- Ajoute une sixième pièce : clic droit sur une pièce dans la Hiérarchie, **Dupliquer**, puis place-la. N'oublie pas de changer le `5` du drapeau.
