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
};
