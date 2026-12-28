// Complément compilé avec les scripts du jeu. Réutilise le canal texte de Maxy.dll version 1.
// Chaque texte porte sa longueur en unités UTF-16, pour accepter aussi les deux-points et les retours à la ligne.
global using static Maxy.Game4;
namespace Maxy
{
    public static class Game4
    {
        static string Field(string s) { s ??= ""; return s.Length.ToString(System.Globalization.CultureInfo.InvariantCulture) + ":" + s; }
        static string Call(int op, GameObject obj = null, string a = "", string b = "", double x = 0, double y = 0, double z = 0, double h = 0, string c = "", string d = "")
        {
            var head = FormattableString.Invariant($"\u0001maxy4:{op}:{x}:{y}:{z}:{h}:");
            return Script.Vars[head + Field(obj?.Name) + Field(a) + Field(b) + Field(c) + Field(d)].Text;
        }

        public static bool Drive(this GameObject obj, float gas, float steer = 0, float brake = 0, bool handbrake = false) => Call(0, obj, x: gas, y: steer, z: brake, h: handbrake ? 1 : 0) == "1";
        public static float VehicleSpeed(this GameObject obj) => float.Parse(Call(1, obj), System.Globalization.CultureInfo.InvariantCulture);
        public static bool Ragdoll(this GameObject obj, float x = 0, float y = 0, float z = 0) => Call(2, obj, x: x, y: y, z: z) == "1";
        public static void StandUp(this GameObject obj, float seconds = 0.4f) => Call(3, obj, x: seconds);
        public static bool FadeAnimation(this GameObject obj, string name, float seconds = 0.25f) => Call(4, obj, name, x: seconds) == "1";
        public static bool BlendAnimation(this GameObject obj, string a, string b, float weight, float seconds = 0.25f) => Call(5, obj, a, b, weight, seconds) == "1";
        public static bool AnimationState(this GameObject obj, float speed, bool air = false, string idle = "Idle", string walk = "Walk", string run = "Run", string jump = "Jump", float seconds = 0.2f) => Call(6, obj, idle, walk, speed, air ? 1 : 0, seconds, 0, run, jump) == "1";

        public static bool SaveSlot(string slot, string text, int version = 1) => Call(7, null, slot, text, version) == "1";
        public static string LoadSlot(string slot, int version = 0) => Call(8, null, slot, x: version);
        public static int SlotVersion(string slot) => int.Parse(Call(9, null, slot), System.Globalization.CultureInfo.InvariantCulture);
        public static bool DeleteSlot(string slot) => Call(10, null, slot) == "1";
        public static void PlayCine(string name) => Call(11, null, name);
        public static void StopCine() => Call(12);
        public static bool CinePlaying() => Call(13) == "1";
        public static void StartDialogue(string name) => Call(14, null, name);
        public static void NextDialogue() => Call(15);
        public static void ChooseDialogue(int index) => Call(16, x: index);
        public static void StopDialogue() => Call(17);
        public static bool DialogueActive() => Call(18) == "1";
        public static string Quest(string name) => Call(19, null, name);
        public static void SetQuest(string name, string state) => Call(20, null, name, state);
    }
}
