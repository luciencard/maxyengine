// MaxyEngine en C#. Un script = une classe qui hérite de Maxy.Script, attachée à un objet du jeu.
// Compilé par tools/build-csharp.mjs en bin/Maxy.dll, livré avec les jeux qui ont des scripts C#.
using System; using System.Collections.Generic; using System.ComponentModel; using System.Diagnostics; using System.Globalization; using System.IO;
using System.Linq; using System.Numerics; using System.Reflection; using System.Runtime.InteropServices.JavaScript; using System.Text; using System.Threading;

namespace Maxy
{
    /// <summary>Un objet du jeu. Find() renvoie toujours le même GameObject pour le même objet : == marche.</summary>
    public sealed class GameObject
    {
        internal readonly int Id;
        static readonly Dictionary<int, GameObject> All = new();
        GameObject(int id) { Id = id; }
        internal static GameObject Of(int id) { if (id == 0) return null; if (!All.TryGetValue(id, out var o)) All[id] = o = new GameObject(id); return o; }
        internal static void Forget() => All.Clear();
        float Get(int p) => (float)Bridge.Get(Id, p);
        void Set(int p, float v) => Bridge.Set(Id, p, v);
        Vector3 Get3(int p) => new(Get(p), Get(p + 1), Get(p + 2));
        void Set3(int p, Vector3 v) { Set(p, v.X); Set(p + 1, v.Y); Set(p + 2, v.Z); }

        public string Name => Bridge.Name(Id);
        /// <summary>Faux si l'objet a été supprimé.</summary>
        public bool Exists => Bridge.Get(Id, 16) != 0;
        public float X { get => Get(0); set => Set(0, value); }
        public float Y { get => Get(1); set => Set(1, value); }
        public float Z { get => Get(2); set => Set(2, value); }
        public Vector3 Position { get => Get3(0); set => Set3(0, value); }
        /// <summary>En degrés.</summary>
        public Vector3 Rotation { get => Get3(3); set => Set3(3, value); }
        public Vector3 Scale { get => Get3(6); set => Set3(6, value); }
        public Vector3 Velocity { get => Get3(9); set => Set3(9, value); }
        public bool Visible { get => Get(12) != 0; set => Set(12, value ? 1 : 0); }
        public bool OnGround => Get(13) != 0;
        /// <summary>Projets 2D : direction en degrés.</summary>
        public float Direction { get => Get(14); set => Set(14, value); }
        /// <summary>Projets 2D : taille en %.</summary>
        public float Size { get => Get(15); set => Set(15, value); }

        /// <summary>Se déplace en tenant compte des collisions.</summary>
        public void Move(float x, float y = 0, float z = 0) => Bridge.Call(Id, 0, x, y, z);
        public void Move(Vector3 d) => Move(d.X, d.Y, d.Z);
        public void MoveForward(float distance) => Bridge.Call(Id, 1, distance, 0, 0);
        public void Rotate(float x, float y, float z) => Bridge.Call(Id, 2, x, y, z);
        public void LookAt(Vector3 point) => Bridge.Call(Id, 3, point.X, point.Y, point.Z);
        public void LookAt(string objet) => Bridge.With(Id, 6, objet, 0);
        public void Physics(bool on) => Bridge.Call(Id, 4, on ? 1 : 0, 0, 0);
        public void Jump(float force = 6) => Bridge.Call(Id, 5, force, 0, 0);
        public void Destroy() => Bridge.Call(Id, 6, 0, 0, 0);
        public void GoTo(float x, float y) => Bridge.Call(Id, 7, x, y, 0);
        public void Turn(float degres) => Bridge.Call(Id, 8, degres, 0, 0);
        public bool Touching(string nom = "anything") => Bridge.With(Id, 0, nom, 0) != 0;
        public float DistanceTo(string nom) => (float)Bridge.With(Id, 1, nom, 0);
        public void Say(object texte, float secondes = 0) => Bridge.With(Id, 2, Script.Show(texte), secondes);
        public void SetColor(string couleur) => Bridge.With(Id, 3, couleur, 0);
        public void PlayAnimation(string nom, bool uneFois = false) => Bridge.With(Id, 4, nom, uneFois ? 1 : 0);
        public void PlayClip(string nom, bool uneFois = false) => Bridge.With(Id, 5, nom, uneFois ? 1 : 0);

        /// <summary>3D : marche vers un objet en contournant les obstacles (vitesse en mètres par seconde).</summary>
        public void WalkTo(string objet, float vitesse = 3) => Bridge.With(Id, 7, objet, vitesse);
        /// <summary>3D : marche vers un point en contournant les obstacles.</summary>
        public void WalkTo(Vector3 point, float vitesse = 3) { Bridge.Call(Id, 12, vitesse, 0, 0); Bridge.Call(Id, 9, point.X, point.Y, point.Z); }
        public void StopWalking() => Bridge.Call(Id, 10, 0, 0, 0);
        public bool Walking => Get(17) != 0;
        /// <summary>Longueur du chemin jusqu'à l'objet, ou -1 s'il est inaccessible.</summary>
        public float PathLength(string objet) => (float)Bridge.With(Id, 10, objet, 0);
        /// <summary>Vrai si l'objet est devant, sans mur entre les deux, à max mètres au plus (0 : sans limite).</summary>
        public bool CanSee(string objet, float max = 0) => Bridge.With(Id, 8, objet, max) != 0;
        /// <summary>3D, physique Rapier : relie cet objet à un autre. Faux si c'est impossible (voir la console).</summary>
        public bool Attach(string objet, Joint type = Joint.Fixed) => Bridge.With(Id, 9, objet, (int)type) != 0;
        public void Detach() => Bridge.Call(Id, 11, 0, 0, 0);
        /// <summary>2D : vrai si le lutin touche une tuile pleine de cette carte (sol, mur).</summary>
        public bool TouchingSolidTiles(string carte = "Tuiles") => Bridge.With(Id, 11, carte, 0) != 0;
        public override string ToString() => Name;
    }

    /// <summary>Liaisons de Attach() : fixe, rotule, corde, ressort, charnières autour de x, y ou z.</summary>
    public enum Joint { Fixed, Ball, Rope, Spring, HingeX, HingeY, HingeZ }

    /// <summary>Une variable de la Scène, partagée avec tous les langages : Vars["score"] += 10;</summary>
    public readonly struct Var : IEquatable<Var>
    {
        readonly string key; readonly object value;
        internal static Var Named(string k) => new(k, null);
        Var(string k, object v) { key = k; value = v; }
        internal void Store(string k) { if (value is double d) Bridge.VarSet(k, d); else Bridge.VarSetText(k, ToString()); }
        public string Text => ToString();
        public override string ToString() => value is string s ? s : value is double d ? Script.Show(d) : key == null ? "" : Bridge.VarText(key);
        public static implicit operator double(Var v) => v.value is double d ? d : v.key != null ? Bridge.VarGet(v.key) : double.TryParse(v.value as string, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) ? n : 0;
        public static explicit operator float(Var v) => (float)(double)v;
        public static explicit operator int(Var v) => (int)(double)v;
        public static implicit operator Var(double v) => new(null, v);
        public static implicit operator Var(string v) => new(null, v ?? "");
        public static bool operator ==(Var a, Var b) => a.Equals(b);
        public static bool operator !=(Var a, Var b) => !a.Equals(b);
        public bool Equals(Var o) => value is double || o.value is double ? (double)this == (double)o : ToString() == o.ToString();
        public override bool Equals(object o) => o is Var v && Equals(v);
        public override int GetHashCode() => ToString().GetHashCode();
    }
    public sealed class VarTable { internal VarTable() { } public Var this[string nom] { get => Var.Named(nom); set => value.Store(nom); } }
    public readonly struct MouseState { public readonly float X, Y; public readonly bool Down; internal MouseState(float x, float y, bool d) { X = x; Y = y; Down = d; } }
    /// <summary>Élément de l'onglet Interface : Ui("Score").SetText("Score : ", 10);</summary>
    public readonly struct UiElement
    {
        readonly string n; internal UiElement(string nom) { n = nom; }
        public void SetText(params object[] valeurs) => Bridge.UiText(n, Script.Join(valeurs));
        public void SetValue(double pourcent) => Bridge.UiValue(n, pourcent);
        public void Show() => Bridge.UiShow(n, true);
        public void Hide() => Bridge.UiShow(n, false);
    }

    /// <summary>Carte de tuiles d'un projet 2D : Tilemap("Tuiles").Set(3, 5, 2); Colonnes et rangées depuis 0, en haut à gauche ; -1 = vide.</summary>
    public readonly struct TilemapElement
    {
        readonly string n; internal TilemapElement(string nom) { n = nom; }
        public int Tile(int colonne, int rangee) => (int)Bridge.Tile(0, n, colonne, rangee, 0, 0, 0);
        public void Set(int colonne, int rangee, int tuile) => Bridge.Tile(1, n, colonne, rangee, tuile, 0, 0);
        /// <summary>La tuile à cet endroit de la scène.</summary>
        public int TileAt(float x, float y) => (int)Bridge.Tile(2, n, x, y, 0, 0, 0);
        public bool SolidAt(float x, float y) => Bridge.Tile(3, n, x, y, 0, 0, 0) != 0;
        public void Fill(int c1, int r1, int c2, int r2, int tuile) => Bridge.Tile(4, n, c1, r1, c2, r2, tuile);
        public void Scroll(float x, float y) => Bridge.Tile(5, n, x, y, 0, 0, 0);
    }
    /// <summary>Lumière 2D : Light2D("Torche").Radius = 200;</summary>
    public sealed class Light2DElement
    {
        readonly string n; internal Light2DElement(string nom) { n = nom; }
        float Get(string p) => (float)Bridge.Light(6, n, p, 0, 0, 0);
        void Put(string p, float v) => Bridge.Light(5, n, p, v, 0, 0);
        public float X { get => Get("x"); set => SetPosition(value, Y); }
        public float Y { get => Get("y"); set => SetPosition(X, value); }
        public float Radius { get => Get("radius"); set => Put("radius", value); }
        public float Intensity { get => Get("intensity"); set => Put("intensity", value); }
        public float Glow { get => Get("glow"); set => Put("glow", value); }
        public float Flicker { get => Get("flicker"); set => Put("flicker", value); }
        public bool Visible { get => Get("visible") != 0; set => Put("visible", value ? 1 : 0); }
        public void SetPosition(float x, float y) => Bridge.Light(2, n, "", x, y, 0);
        public void SetColor(string couleur) => Bridge.Light(4, n, couleur, 0, 0, 0);
        /// <summary>Suit un lutin, décalée de dx et dy.</summary>
        public void Follow(string lutin, float dx = 0, float dy = 0) => Bridge.Light(3, n, lutin, dx, dy, 0);
        public void Remove() => Bridge.Light(1, n, "", 0, 0, 0);
    }
    /// <summary>Lumières de toute la scène 2D : Lights2D.Enabled = true; Lights2D.Darkness = 0.8f; (0 plein jour, 1 noir)</summary>
    public static class Lights2D
    {
        public static bool Enabled { get => Bridge.Light(8, "", "enabled", 0, 0, 0) != 0; set => Bridge.Light(7, "", "enabled", value ? 1 : 0, 0, 0); }
        public static float Darkness { get => (float)Bridge.Light(8, "", "darkness", 0, 0, 0); set => Bridge.Light(7, "", "darkness", value, 0, 0); }
        public static void SetAmbient(string couleur) => Bridge.Light(9, "", couleur, 0, 0, 0);
    }

    /// <summary>Classe de base d'un script. Écris seulement les méthodes dont tu as besoin.</summary>
    public abstract class Script
    {
        internal static GameObject Next;
        /// <summary>L'objet qui porte ce script.</summary>
        public GameObject Me { get; } = Next;
        public virtual void Start() { }
        public virtual void Update(float dt) { }
        public virtual void FixedUpdate(float dt) { }
        public virtual void OnCollision(GameObject autre) { }
        public virtual void OnMessage(string message) { }
        public virtual void OnClick() { }
        public virtual void OnDestroy() { }

        // ---------- Le jeu ----------
        public static VarTable Vars { get; } = new();
        public static float Time => (float)Bridge.World(0);
        public static bool Is3D => Bridge.World(6) != 0;
        public static MouseState Mouse => new((float)Bridge.World(3), (float)Bridge.World(4), Bridge.World(5) != 0);
        public static void Log(params object[] valeurs) => Bridge.Log(0, Join(valeurs));
        public static void Warn(params object[] valeurs) => Bridge.Log(1, Join(valeurs));
        /// <summary>L'objet de ce nom, ou null.</summary>
        public static GameObject Find(string nom) => GameObject.Of(Bridge.Find(nom));
        /// <summary>"horizontal" ou "vertical" : flèches, ZQSD, manette, de -1 à 1.</summary>
        public static float Axis(string axe) => (float)Bridge.World(axe == "vertical" ? 2 : 1);
        public static bool Key(string touche) => Bridge.Key(touche, false);
        public static bool KeyPressed(string touche) => Bridge.Key(touche, true);
        public static float Random(float a = 0, float b = 1) => a + (b - a) * (float)System.Random.Shared.NextDouble();
        public static void Send(string message) => Bridge.Send(message);
        public static void GoToScene(string nom) => Bridge.GoToScene(nom);
        public static UiElement Ui(string nom) => new(nom);
        /// <summary>Projets 2D : carte de tuiles, lumière 2D.</summary>
        public static TilemapElement Tilemap(string nom = "Tuiles") => new(nom);
        public static Light2DElement Light2D(string nom) => new(nom);
        public static Light2DElement CreateLight2D(string nom, float x, float y, float rayon = 160, string couleur = "#ffd9a0") { Bridge.Light(0, nom, couleur, x, y, rayon); return new(nom); }
        /// <summary>Hauteur du sol ou de l'eau ; « sinon » s'il n'y en a pas à cet endroit.</summary>
        public static float TerrainHeight(float x, float z, float sinon = 0) { var h = Bridge.Height(false, x, z); return double.IsNaN(h) ? sinon : (float)h; }
        public static float WaterHeight(float x, float z, float sinon = 0) { var h = Bridge.Height(true, x, z); return double.IsNaN(h) ? sinon : (float)h; }
        internal static string Join(object[] valeurs) => valeurs == null ? "null" : string.Concat(valeurs.Select(Show));
        internal static string Show(object v) => v switch
        {
            null => "null", string s => s, bool b => b ? "true" : "false", float or double => Number(Convert.ToDouble(v), v is float),
            IFormattable n => n.ToString(null, CultureInfo.InvariantCulture), _ => v.ToString() ?? ""
        };
        /// <summary>6 décimales au plus ; un float n'a que 7 chiffres justes.</summary>
        static string Number(double v, bool single)
        {
            double a = Math.Abs(v); if (!(a < (single ? 1e7 : 1e15))) return v.ToString(CultureInfo.InvariantCulture);
            return Math.Round(v, single && a >= 1 ? Math.Max(0, 6 - (int)Math.Floor(Math.Log10(a))) : 6).ToString(CultureInfo.InvariantCulture);
        }
    }

    /// <summary>Appelé par le compilateur à chaque tour de boucle et au début de chaque méthode. Ne pas utiliser soi-même.</summary>
    [EditorBrowsable(EditorBrowsableState.Never)]
    public static class Guard
    {
        /// <summary>Le compteur est augmenté dans le script lui-même : un appel à chaque tour de boucle rendait les calculs 4 à 9 fois plus lents.</summary>
        public static int Turns;
        public static void Check() { if (Bridge.Stuck()) throw new StopException("boucle sans fin : le script a bloqué le jeu pendant 5 secondes. Vérifie la condition de sortie"); }
        public static void Enter()
        {
            if ((++Turns & 1023) == 0) Check();
            if (!System.Runtime.CompilerServices.RuntimeHelpers.TryEnsureSufficientExecutionStack()) throw new StopException("trop d'appels imbriqués : une méthode s'appelle elle-même sans s'arrêter");
        }
    }
    sealed class StopException : Exception { public StopException(string m) : base(m) { } }

    static partial class Bridge
    {
        [JSImport("get", "maxy")] internal static partial double Get(int id, int p);
        [JSImport("set", "maxy")] internal static partial void Set(int id, int p, double v);
        [JSImport("call", "maxy")] internal static partial void Call(int id, int a, double x, double y, double z);
        [JSImport("withText", "maxy")] internal static partial double With(int id, int a, string t, double n);
        [JSImport("name", "maxy")] internal static partial string Name(int id);
        [JSImport("world", "maxy")] internal static partial double World(int k);
        [JSImport("log", "maxy")] internal static partial void Log(int level, string t);
        [JSImport("stuck", "maxy")] internal static partial bool Stuck();
        [JSImport("find", "maxy")] internal static partial int Find(string n);
        [JSImport("key", "maxy")] internal static partial bool Key(string k, bool once);
        [JSImport("height", "maxy")] internal static partial double Height(bool water, double x, double z);
        [JSImport("varGet", "maxy")] internal static partial double VarGet(string k);
        [JSImport("varSet", "maxy")] internal static partial void VarSet(string k, double v);
        [JSImport("varText", "maxy")] internal static partial string VarText(string k);
        [JSImport("varSetText", "maxy")] internal static partial void VarSetText(string k, string v);
        [JSImport("send", "maxy")] internal static partial void Send(string m);
        [JSImport("goToScene", "maxy")] internal static partial void GoToScene(string n);
        [JSImport("uiText", "maxy")] internal static partial void UiText(string n, string v);
        [JSImport("uiValue", "maxy")] internal static partial void UiValue(string n, double v);
        [JSImport("later", "maxy")] internal static partial void Later();
        [JSImport("tile", "maxy")] internal static partial double Tile(int a, string n, double x, double y, double z, double u, double v);
        [JSImport("light", "maxy")] internal static partial double Light(int a, string n, string t, double x, double y, double r);
        [JSImport("uiShow", "maxy")] internal static partial void UiShow(string n, bool on);
    }

    /// <summary>La suite d'un « await » repasse par le moteur : elle garde son script, et une erreur n'arrête que lui.
    /// Le contexte est retiré à la fin de chaque appel : sinon .NET, qui n'a qu'un fil, se croit encore dans le script et reprend sans prévenir.</summary>
    sealed class ScriptContext : SynchronizationContext
    {
        internal static readonly Queue<(ScriptContext Owner, SendOrPostCallback Do, object State)> Todo = new();
        internal readonly int Id; internal bool Dead; internal ScriptContext(int id) { Id = id; }
        public override void Post(SendOrPostCallback d, object state) { if (Dead) return; Todo.Enqueue((this, d, state)); if (Todo.Count == 1) Bridge.Later(); }
        public override void Send(SendOrPostCallback d, object state) => d(state);
        public override SynchronizationContext CreateCopy() => this;
    }

    /// <summary>Ce que le moteur appelle (renderer/maxycs.js). Une erreur est renvoyée en texte « méthode+position,…|message », jamais lancée.</summary>
    public static partial class Host
    {
        const int Abi = 1;
        static Assembly scripts; static readonly List<(Script Do, ScriptContext Context)> list = new() { default };
        static readonly string[] Hooks = { "Start", "Update", "FixedUpdate", "OnCollision", "OnMessage", "OnClick", "OnDestroy" };

        static void Main() { }
        [JSExport] internal static int Version() => Abi;
        [JSExport] internal static string Load(byte[] dll)
        {
            try { Console.SetOut(new Out(0)); Console.SetError(new Out(2)); scripts = Assembly.Load(dll); list.RemoveRange(1, list.Count - 1); GameObject.Forget(); ScriptContext.Todo.Clear(); return null; } catch (Exception e) { return Describe(e); }
        }
        /// <summary>« numéro méthodes » (un bit par méthode écrite dans le script), ou « !erreur ».</summary>
        [JSExport] internal static string Create(string type, int me)
        {
            var context = new ScriptContext(list.Count); SynchronizationContext.SetSynchronizationContext(context);
            try
            {
                var t = scripts.GetType(type, true); Script.Next = GameObject.Of(me);
                var s = (Script)Activator.CreateInstance(t, true); list.Add((s, context)); int bits = 0;
                for (int i = 0; i < Hooks.Length; i++) if (t.GetMethods().Any(m => m.Name == Hooks[i] && m.IsVirtual && m.GetBaseDefinition().DeclaringType == typeof(Script) && m.DeclaringType != typeof(Script))) bits |= 1 << i;
                return (list.Count - 1) + " " + bits;
            }
            catch (Exception e) { context.Dead = true; return "!" + Describe(e); } finally { SynchronizationContext.SetSynchronizationContext(null); }
        }
        [JSExport] internal static string Run(int id, int hook, double v, string text)
        {
            var (s, context) = list[id]; SynchronizationContext.SetSynchronizationContext(context);
            try
            {
                switch (hook) { case 0: s.Start(); break; case 1: s.Update((float)v); break; case 2: s.FixedUpdate((float)v); break; case 3: s.OnCollision(GameObject.Of((int)v)); break; case 4: s.OnMessage(text); break; case 5: s.OnClick(); break; case 6: s.OnDestroy(); break; }
                return null;
            }
            catch (Exception e) { context.Dead = true; return Describe(e); } finally { SynchronizationContext.SetSynchronizationContext(null); }
        }
        /// <summary>Le script est fini : ce qu'il attend encore est oublié.</summary>
        [JSExport] internal static void Free(int id) => list[id].Context.Dead = true;
        /// <summary>Script dont la suite d'un « await » est prête, ou 0.</summary>
        [JSExport] internal static int Next() { while (ScriptContext.Todo.TryPeek(out var w)) { if (!w.Owner.Dead) return w.Owner.Id; ScriptContext.Todo.Dequeue(); } return 0; }
        [JSExport] internal static string Pump()
        {
            var (owner, run, state) = ScriptContext.Todo.Dequeue(); SynchronizationContext.SetSynchronizationContext(owner);
            try { run(state); return null; } catch (Exception e) { owner.Dead = true; return Describe(e); } finally { SynchronizationContext.SetSynchronizationContext(null); }
        }
        static string Describe(Exception e)
        {
            while (e.InnerException != null && e is TargetInvocationException or TypeInitializationException or AggregateException) e = e.InnerException;
            string message = e switch
            {
                StopException or JSException => e.Message,
                NullReferenceException => "objet vide (null) : Find() ne trouve rien, ou une variable n'a pas reçu de valeur",
                IndexOutOfRangeException => "case demandée en dehors du tableau",
                ArgumentOutOfRangeException a => "valeur hors limites" + (a.ParamName == "index" ? " : case demandée en dehors de la liste" : " (" + a.ParamName + ")"),
                DivideByZeroException => "division entière par zéro",
                KeyNotFoundException => "clé absente du dictionnaire",
                InvalidCastException => "conversion impossible entre ces deux types",
                FormatException => "ce texte n'est pas un nombre valable",
                InsufficientExecutionStackException => "trop d'appels imbriqués : une méthode s'appelle elle-même sans s'arrêter",
                OutOfMemoryException => "mémoire pleine",
                PlatformNotSupportedException => "cette fonction de .NET n'existe pas dans un jeu (threads, fichiers, processus)",
                _ => e.GetType() == typeof(Exception) ? e.Message : e.GetType().Name + " : " + e.Message
            };
            var at = new StackTrace(e, false).GetFrames().Where(f => f.GetMethod() is { } m && m.Module.Assembly == scripts).Take(8).Select(f => (f.GetMethod().MetadataToken & 0xffffff) + "+" + f.GetILOffset());
            return string.Join(",", at) + "|" + message;
        }
        sealed class Out : TextWriter
        {
            readonly int level; readonly StringBuilder b = new(); public Out(int l) { level = l; }
            public override Encoding Encoding => Encoding.UTF8;
            public override void Write(char c) { if (c == '\n') { Bridge.Log(level, b.ToString()); b.Clear(); } else if (c != '\r') b.Append(c); }
        }
    }
}
