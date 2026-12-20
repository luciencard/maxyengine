// Pilote de Roslyn (le compilateur C# de Microsoft, licence MIT), exécuté par .NET en WebAssembly : compilers/csharp-worker.mjs.
// Tous les fichiers .cs du projet donnent une seule bibliothèque, comme dans les autres moteurs : une classe d'un fichier sert dans un autre.
using System; using System.Collections.Generic; using System.Collections.Immutable; using System.Globalization; using System.IO; using System.Linq;
using System.Reflection.Metadata; using System.Reflection.Metadata.Ecma335; using System.Reflection.PortableExecutable; using System.Runtime.InteropServices.JavaScript; using System.Text; using System.Text.Json; using System.Threading.Tasks;
using Microsoft.CodeAnalysis; using Microsoft.CodeAnalysis.CSharp; using Microsoft.CodeAnalysis.CSharp.Syntax; using Microsoft.CodeAnalysis.Emit; using Microsoft.CodeAnalysis.Text;

namespace MaxyCompiler
{
    public static partial class Program
    {
        static readonly Dictionary<string, (MetadataReference Ref, string[] Uses)> Libs = new();
        static readonly CSharpParseOptions Parse = new(LanguageVersion.Latest);
        static readonly SyntaxTree Usings = CSharpSyntaxTree.ParseText("global using System; global using System.Collections.Generic; global using System.Linq; global using Maxy; global using static Maxy.Script; global using Vector3 = System.Numerics.Vector3;", Parse, "", Encoding.UTF8);
        static CultureInfo french = CultureInfo.InvariantCulture;
        static readonly CSharpCompilationOptions Options = new(OutputKind.DynamicallyLinkedLibrary, optimizationLevel: OptimizationLevel.Release, concurrentBuild: false, deterministic: true,
            specificDiagnosticOptions: new[] { "CS1701", "CS1702", "CS0649", "CS0169", "CS0414", "CS8632", "CS1591", "CS0436" }.ToDictionary(k => k, _ => ReportDiagnostic.Suppress));

        static void Main() { }

        [JSExport] internal static void AddLibrary(string name, byte[] dll)
        {
            using var pe = new PEReader(new MemoryStream(dll)); if (!pe.HasMetadata) return; var m = pe.GetMetadataReader();
            Libs[name] = (MetadataReference.CreateFromImage(dll), m.AssemblyReferences.Select(h => m.GetString(m.GetAssemblyReference(h).Name)).ToArray());
        }
        /// <summary>Réveille la file des tâches : sans cela, la première compilation attend une tâche qui ne part jamais.</summary>
        [JSExport] internal static async Task Warm() { await Task.Run(() => { }); }
        [JSExport] internal static void Language(string code) { try { french = CultureInfo.GetCultureInfo(code); } catch (CultureNotFoundException) { /* messages en anglais */ } }

        /// <summary>Un fichier : texte d'origine, et texte avec les gardes (mêmes lignes ; « moves » retrouve la colonne d'origine).</summary>
        sealed class Source
        {
            public readonly string Path; public readonly SyntaxTree Tree; readonly SourceText text; readonly List<(int At, int Length)> moves = new();
            readonly List<(int At, int Order, string Code)> add = new();
            const string T = "if((++global::Maxy.Guard.Turns&1023)==0)global::Maxy.Guard.Check();", E = "global::Maxy.Guard.Enter();";

            public Source(string path, string code)
            {
                Path = path; text = SourceText.From(code, Encoding.UTF8);
                foreach (var n in CSharpSyntaxTree.ParseText(text, Parse, path).GetRoot().DescendantNodes()) Visit(n);
                add.Sort((a, b) => a.At != b.At ? a.At.CompareTo(b.At) : a.Order.CompareTo(b.Order));
                var o = new StringBuilder(); int last = 0; foreach (var (at, _, more) in add) { o.Append(code, last, at - last).Append(more); moves.Add((at, more.Length)); last = at; }
                o.Append(code, last, code.Length - last); Tree = CSharpSyntaxTree.ParseText(SourceText.From(o.ToString(), Encoding.UTF8), Parse, path);
            }
            void Visit(SyntaxNode n)
            {
                switch (n)
                {
                    case WhileStatementSyntax w: Loop(w.Statement); break;
                    case DoStatementSyntax d: Loop(d.Statement); break;
                    case ForStatementSyntax f: Loop(f.Statement); break;
                    case CommonForEachStatementSyntax e: Loop(e.Statement); break;
                    case LabeledStatementSyntax l when !l.ColonToken.IsMissing: add.Add((l.ColonToken.Span.End, 0, T)); break;
                    case BaseMethodDeclarationSyntax m: if (m.Body != null) Open(m.Body); else Arrow(m.ExpressionBody, m.SemicolonToken, !(m is ConstructorDeclarationSyntax or DestructorDeclarationSyntax || m is MethodDeclarationSyntax x && IsVoid(x.ReturnType)), m.Modifiers); break;
                    case LocalFunctionStatementSyntax f: if (f.Body != null) Open(f.Body); else Arrow(f.ExpressionBody, f.SemicolonToken, !IsVoid(f.ReturnType), f.Modifiers); break;
                    case AccessorDeclarationSyntax a: if (a.Body != null) Open(a.Body); else Arrow(a.ExpressionBody, a.SemicolonToken, a.Keyword.IsKind(SyntaxKind.GetKeyword), a.Modifiers); break;
                    case PropertyDeclarationSyntax p: Arrow(p.ExpressionBody, p.SemicolonToken, true, p.Modifiers, "{get{", "}}"); break;
                    case IndexerDeclarationSyntax p: Arrow(p.ExpressionBody, p.SemicolonToken, true, p.Modifiers, "{get{", "}}"); break;
                    case AnonymousFunctionExpressionSyntax f: if (f.Block != null) Open(f.Block); break;
                }
            }
            void Open(BlockSyntax b) { if (!b.OpenBraceToken.IsMissing) add.Add((b.OpenBraceToken.Span.End, 0, E)); }
            void Loop(StatementSyntax s)
            {
                if (s is BlockSyntax b) { if (!b.OpenBraceToken.IsMissing) add.Add((b.OpenBraceToken.Span.End, 0, T)); }
                else if (!s.IsMissing && !s.ContainsDiagnostics) { add.Add((s.SpanStart, 0, "{" + T)); add.Add((s.Span.End, 1, "}")); }
            }
            /// <summary>int F(int n) => F(n + 1); : la méthode courte reçoit des accolades, pour y mettre la garde.</summary>
            void Arrow(ArrowExpressionClauseSyntax a, SyntaxToken semi, bool value, SyntaxTokenList modifiers, string open = "{", string close = "}")
            {
                if (a == null || a.ContainsDiagnostics || a.Expression.IsMissing || semi.IsMissing || a.Expression is ThrowExpressionSyntax or RefExpressionSyntax || modifiers.Any(SyntaxKind.AsyncKeyword)) return;
                add.Add((a.ArrowToken.SpanStart, 0, open + E + (value ? "return /*" : "/*"))); add.Add((a.ArrowToken.Span.End, 0, "*/")); add.Add((semi.Span.End, 1, close));
            }
            static bool IsVoid(TypeSyntax t) => t is PredefinedTypeSyntax p && p.Keyword.IsKind(SyntaxKind.VoidKeyword);
            public LinePosition Original(int at) { int shift = 0; foreach (var (p, n) in moves) { if (p + shift >= at) break; shift = Math.Min(shift + n, at - p); } return text.Lines.GetLinePosition(Math.Clamp(at - shift, 0, text.Length)); }
        }

        /// <summary>request : { files: { chemin: texte }, check }. Réponse : { errors, warnings, classes: { chemin: type }, libs: [noms], dll, lines }.</summary>
        [JSExport] internal static string Compile(string request)
        {
            using var q = JsonDocument.Parse(request); bool check = q.RootElement.TryGetProperty("check", out var c) && c.GetBoolean();
            var all = q.RootElement.GetProperty("files").EnumerateObject().Select(f => new Source(f.Name, f.Value.GetString() ?? "")).ToList(); var live = all.ToList();
            var errors = new List<(string, LinePosition, string, string)>(); var warnings = new List<(string, LinePosition, string, string)>(); byte[] dll = null, pdb = null; CSharpCompilation comp = null;
            for (int pass = 0; ; pass++)
            {
                comp = CSharpCompilation.Create("Scripts", live.Select(s => s.Tree).Append(Usings), Libs.Values.Select(l => l.Ref), Options);
                using var a = new MemoryStream(); using var b = new MemoryStream(); ImmutableArray<Diagnostic> found; bool good;
                if (check) { found = comp.GetDiagnostics(); good = !found.Any(d => d.Severity == DiagnosticSeverity.Error); }
                else { var r = comp.Emit(a, b, options: new EmitOptions(debugInformationFormat: DebugInformationFormat.PortablePdb)); found = r.Diagnostics; good = r.Success; }
                var broken = new HashSet<Source>();
                foreach (var d in found.Where(d => d.Severity >= DiagnosticSeverity.Warning && !d.IsSuppressed).OrderBy(d => d.Location.SourceSpan.Start))
                {
                    var s = live.FirstOrDefault(x => x.Tree == d.Location.SourceTree); bool bad = d.Severity == DiagnosticSeverity.Error;
                    if (s == null) { if (bad) errors.Add((all.Count > 0 ? all[0].Path : "", default, d.Id, d.GetMessage(french))); continue; }
                    var at = s.Original(d.Location.SourceSpan.Start);
                    if (!bad) { if (pass == 0) warnings.Add((s.Path, at, d.Id, d.GetMessage(french))); continue; }
                    if (broken.Add(s) || pass == 0) errors.Add((s.Path, at, d.Id, pass == 0 ? d.GetMessage(french) : "ce script a besoin d'un autre fichier C# qui a des fautes (" + d.GetMessage(french) + ")"));
                }
                if (good) { dll = a.ToArray(); pdb = b.ToArray(); break; }
                if (check || broken.Count == 0) break;
                live.RemoveAll(broken.Contains);      // un fichier avec une faute n'empêche pas les autres scripts de marcher
            }
            var classes = new Dictionary<string, string>(); var script = comp.GetTypeByMetadataName("Maxy.Script");
            foreach (var s in live)
            {
                var model = comp.GetSemanticModel(s.Tree); var types = s.Tree.GetRoot().DescendantNodes().OfType<ClassDeclarationSyntax>().Select(n => model.GetDeclaredSymbol(n)).Where(t => t != null && !t.IsAbstract && !t.IsGenericType && Inherits(t, script)).ToList();
                var t = types.FirstOrDefault(x => x.Name == Path.GetFileNameWithoutExtension(s.Path)) ?? types.FirstOrDefault(); if (t != null) classes[s.Path] = MetadataName(t);
            }
            using var o = new MemoryStream(); using (var w = new Utf8JsonWriter(o))
            {
                w.WriteStartObject(); Write(w, "errors", errors); Write(w, "warnings", warnings);
                w.WriteStartObject("classes"); foreach (var (k, v) in classes) w.WriteString(k, v); w.WriteEndObject();
                if (dll != null && !check) { w.WriteStartArray("libs"); foreach (var l in Closure(dll)) w.WriteStringValue(l); w.WriteEndArray(); w.WriteBase64String("dll", dll); Lines(w, pdb); }
                w.WriteEndObject();
            }
            return Encoding.UTF8.GetString(o.ToArray());
        }
        static bool Inherits(INamedTypeSymbol t, INamedTypeSymbol b) { for (var x = t.BaseType; x != null; x = x.BaseType) if (SymbolEqualityComparer.Default.Equals(x, b)) return true; return false; }
        static string MetadataName(INamedTypeSymbol t) => t.ContainingType != null ? MetadataName(t.ContainingType) + "+" + t.MetadataName : t.ContainingNamespace is { IsGlobalNamespace: false } n ? n.ToDisplayString() + "." + t.MetadataName : t.MetadataName;
        static void Write(Utf8JsonWriter w, string name, List<(string File, LinePosition At, string Id, string Message)> list)
        {
            w.WriteStartArray(name); foreach (var d in list) { w.WriteStartObject(); w.WriteString("file", d.File); w.WriteNumber("line", d.At.Line + 1); w.WriteNumber("col", d.At.Character + 1); w.WriteString("id", d.Id); w.WriteString("message", d.Message); w.WriteEndObject(); } w.WriteEndArray();
        }
        /// <summary>lines : { files, at: { numéro de méthode : [position, fichier, ligne, …] } } ; renderer/maxycs.js y retrouve la ligne d'une erreur.</summary>
        static void Lines(Utf8JsonWriter w, byte[] pdb)
        {
            using var p = MetadataReaderProvider.FromPortablePdbStream(new MemoryStream(pdb)); var m = p.GetMetadataReader(); var files = new List<string>(); var docs = new Dictionary<DocumentHandle, int>();
            w.WriteStartObject("lines"); w.WriteStartObject("at");
            foreach (var h in m.MethodDebugInformation)
            {
                var points = m.GetMethodDebugInformation(h).GetSequencePoints().Where(x => !x.IsHidden).ToList(); if (points.Count == 0) continue;
                w.WriteStartArray(MetadataTokens.GetRowNumber(h).ToString(CultureInfo.InvariantCulture));
                foreach (var x in points) { if (!docs.TryGetValue(x.Document, out var d)) { docs[x.Document] = d = files.Count; files.Add(m.GetString(m.GetDocument(x.Document).Name)); } w.WriteNumberValue(x.Offset); w.WriteNumberValue(d); w.WriteNumberValue(x.StartLine); }
                w.WriteEndArray();
            }
            w.WriteEndObject(); w.WriteStartArray("files"); foreach (var f in files) w.WriteStringValue(f); w.WriteEndArray(); w.WriteEndObject();
        }
        /// <summary>Les bibliothèques .NET dont le jeu a vraiment besoin, en suivant les dépendances.</summary>
        static IEnumerable<string> Closure(byte[] dll)
        {
            using var pe = new PEReader(new MemoryStream(dll)); var m = pe.GetMetadataReader(); var seen = new SortedSet<string>(StringComparer.Ordinal);
            var todo = new Queue<string>(m.AssemblyReferences.Select(h => m.GetString(m.GetAssemblyReference(h).Name)).Append("Maxy").Append("System.Private.CoreLib"));
            while (todo.Count > 0) { var n = todo.Dequeue(); if (Libs.TryGetValue(n, out var l) && seen.Add(n)) foreach (var u in l.Uses) todo.Enqueue(u); }
            return seen;
        }
    }
}
