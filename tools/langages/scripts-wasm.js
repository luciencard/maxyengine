// Le même comportement et les mêmes fautes, en C++ (langages compilés en WebAssembly).
module.exports = ({ life, crash }) => {
  life.cpp = `#include <maxy.hpp>
using namespace maxy;

static void plus(TextRef n) { vars[Text("@_") + n] += 1; }

class Vie : public Script {
  void start() override { plus("lancement"); }
  void update(float dt) override { plus("image"); }
  void fixed_update(float dt) override { if (fabsf(dt - 1 / 60.f) < 1e-6f) plus("fixe"); }
  void on_collision(Object autre) override { plus("collision"); vars["@_avec"] = autre.name(); }
  void on_message(Text message) override { if (message == "ping") plus("message"); }
  void on_click() override { plus("clic"); }
  void on_destroy() override { plus("detruit"); }
};
MAXY_SCRIPT(Vie)
`;
  const script = body => `#include <maxy.hpp>\nusing namespace maxy;\nclass A : public Script {\n${body}\n};\nMAXY_SCRIPT(A)\n`;
  crash.cpp = {
    boucle: { name: 'boucle sans fin', line: 7, says: /boucle sans fin/, src: script('  volatile int n = 0;\n  void start() override {\n    while (true)\n      n = n + 1;\n  }').replace('    while (true)\n      n', '    while (true) {\n      n').replace('+ 1;\n', '+ 1; }\n').replace('while (true) {\n      n', 'while (true) {\n n') },
    erreur: { name: 'objet absent', line: 5, says: /objet vide/, src: script('  void update(float dt) override {\n    find("personne").x = 1;\n  }') },
    liste: { name: 'liste dépassée', line: 6, says: /case 9 demandée/, src: script('  List<int> l = {1, 2}; int i = 9;\n  void start() override {\n    log(l[i]);\n  }') },
    memoire: { name: 'pointeur fou', line: 6, says: /mémoire hors limites/, src: script('  int *p = (int *)0x7ffffff0;\n  void start() override {\n    *p = 3;\n  }') },
    recursion: { name: 'récursion sans fin', line: '[4-6]', says: /appels imbriqués|mémoire hors limites/, src: script('  int f(int n) { volatile int t[64]; t[n % 64] = n;\n    return f(n + 1) + t[n % 7]; }\n  void start() override { log(f(1)); }') },
    faute: { name: 'faute de frappe', line: 5, says: /avance_un_peu.*n'existe pas/, src: script('  void start() override {\n    me.avance_un_peu(3);\n  }') }
  };

  life.cs = `using Maxy;

public class Vie : Script
{
    static void Plus(string n) => Vars["@_" + n] += 1;
    public override void Start() => Plus("lancement");
    public override void Update(float dt) => Plus("image");
    public override void FixedUpdate(float dt) { if (Math.Abs(dt - 1 / 60f) < 1e-6f) Plus("fixe"); }
    public override void OnCollision(GameObject autre) { Plus("collision"); Vars["@_avec"] = autre.Name; }
    public override void OnMessage(string message) { if (message == "ping") Plus("message"); }
    public override void OnClick() => Plus("clic");
    public override void OnDestroy() => Plus("detruit");
}
`;
  const classe = (nom, body) => `using Maxy;\npublic class ${nom} : Script\n{\n${body}\n}\n`;
  crash.cs = {
    boucle: { name: 'boucle sans fin', line: 7, says: /boucle sans fin/, src: classe('Boucle', '    int n;\n    public override void Start()\n    {\n        while (true) n++;\n    }') },
    erreur: { name: 'objet absent', line: 6, says: /objet vide/, src: classe('Erreur', '    public override void Update(float dt)\n    {Find("personne").X = 1;}'.replace('{Find', '{\n        Find').replace(';}', ';\n    }')) },
    liste: { name: 'liste dépassée', line: 7, says: /en dehors de la liste/, src: classe('Liste', '    List<int> l = new() { 1, 2 }; int i = 9;\n    public override void Start()\n    {\n        Log(l[i]);\n    }') },
    recursion: { name: 'récursion sans fin', line: 4, says: /appels imbriqués/, src: classe('Recursion', '    int F(int n) => F(n + 1) + 1;\n    public override void Start() => Log(F(1));') },
    exception: { name: 'exception lancée', line: 6, says: /plus de vies/, src: classe('Lancee', '    public override void Start()\n    {\n        throw new Exception("plus de vies");\n    }') },
    faute: { name: 'faute de frappe', line: 6, says: /AvanceUnPeu/, src: classe('Faute', '    public override void Start()\n    {\n        Me.AvanceUnPeu(3);\n    }') }
  };
};
