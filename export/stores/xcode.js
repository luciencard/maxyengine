// Projet Xcode (iPhone et iPad) : une application Swift qui joue le jeu livré dans le dossier « www ». À ouvrir ou compiler sur un Mac.
'use strict';
const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SWIFT = `import UIKit
import WebKit
import UniformTypeIdentifiers

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?
  func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    let w = UIWindow(frame: UIScreen.main.bounds)
    w.backgroundColor = GameController.fond
    w.rootViewController = GameController()
    w.makeKeyAndVisible()
    window = w
    application.isIdleTimerDisabled = true
    return true
  }
}

/// Le jeu en plein écran. Les fichiers sont lus dans l'application : rien ne passe par Internet.
final class GameController: UIViewController, WKNavigationDelegate, WKUIDelegate {
  static let fond = UIColor(red: 13 / 255, green: 15 / 255, blue: 20 / 255, alpha: 1)
  private var web: WKWebView!
  private let fichiers = GameFiles()

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = Self.fond
    let c = WKWebViewConfiguration()
    c.setURLSchemeHandler(fichiers, forURLScheme: "app")
    c.allowsInlineMediaPlayback = true
    c.mediaTypesRequiringUserActionForPlayback = []
    #if DEBUG
    // Pendant les essais, les messages du jeu s'affichent dans la console de Xcode
    let js = "for (const k of ['log', 'warn', 'error']) { const f = console[k]; console[k] = (...a) => { f.apply(console, a); try { webkit.messageHandlers.console.postMessage(k + ' : ' + a.map(String).join(' ')); } catch {} }; }"
    c.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: false))
    c.userContentController.add(Journal(), name: "console")
    #endif
    web = WKWebView(frame: view.bounds, configuration: c)
    web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    web.isOpaque = false
    web.backgroundColor = Self.fond
    web.scrollView.isScrollEnabled = false
    web.scrollView.bounces = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.navigationDelegate = self
    web.uiDelegate = self
    #if DEBUG
    if #available(iOS 16.4, *) { web.isInspectable = true }
    #endif
    view.addSubview(web)
    web.load(URLRequest(url: URL(string: "app://jeu/jouer.html")!))
  }
  override var prefersStatusBarHidden: Bool { true }
  override var prefersHomeIndicatorAutoHidden: Bool { true }
  override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let u = action.request.url, u.scheme == "https" || u.scheme == "http" else { return decisionHandler(.allow) }
    // Safari seulement pour un lien touché par le joueur ; les pages internes du jeu (connexion…) se chargent sans le quitter
    if action.navigationType == .linkActivated || action.targetFrame == nil { UIApplication.shared.open(u); return decisionHandler(.cancel) }
    decisionHandler(action.targetFrame!.isMainFrame ? .cancel : .allow)
  }
  // Mémoire pleine : le jeu redémarre au lieu de rester sur un écran vide
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}

#if DEBUG
final class Journal: NSObject, WKScriptMessageHandler {
  func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) { NSLog("[jeu] %@", String(describing: message.body)) }
}
#endif

/// Répond à app://jeu/... avec les fichiers du dossier www de l'application.
final class GameFiles: NSObject, WKURLSchemeHandler {
  private let root = Bundle.main.bundleURL.appendingPathComponent("www", isDirectory: true).standardizedFileURL
  private var enCours = Set<ObjectIdentifier>()
  private let types = ["js": "text/javascript", "mjs": "text/javascript", "html": "text/html", "css": "text/css", "json": "application/json", "svg": "image/svg+xml", "wasm": "application/wasm", "glb": "model/gltf-binary", "gltf": "model/gltf+json", "ogg": "audio/ogg"]

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let id = ObjectIdentifier(task)
    enCours.insert(id)
    guard let url = task.request.url else { return }
    let file = root.appendingPathComponent(String(url.path.dropFirst())).standardizedFileURL
    let ext = file.pathExtension.lowercased()
    let type = types[ext] ?? UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
    let permis = file.path.hasPrefix(root.path + "/")
    DispatchQueue.global(qos: .userInitiated).async {
      let data = permis ? try? Data(contentsOf: file, options: .mappedIfSafe) : nil
      DispatchQueue.main.async {
        guard self.enCours.remove(id) != nil else { return }
        let body = data ?? Data()
        let head = ["Content-Type": type, "Content-Length": String(body.count), "Cache-Control": "no-cache", "Access-Control-Allow-Origin": "*"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head)!)
        task.didReceive(body)
        task.didFinish()
      }
    }
  }
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { enCours.remove(ObjectIdentifier(task)) }
}
`;
const ORIENT = { paysage: ['LandscapeLeft', 'LandscapeRight'], portrait: ['Portrait'], libre: ['Portrait', 'LandscapeLeft', 'LandscapeRight'] };
function plist(g) {
  const o = k => ORIENT[g.orientation] || ORIENT.paysage, arr = L => `<array>${L.map(s => `<string>UIInterfaceOrientation${s}</string>`).join('')}</array>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>fr</string>
  <key>CFBundleDisplayName</key><string>${x(g.name)}</string>
  <key>CFBundleName</key><string>${x(g.name.slice(0, 15))}</string>
  <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key><string>$(CURRENT_PROJECT_VERSION)</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.games</string>
  <key>LSRequiresIPhoneOS</key><true/>
  <key>ITSAppUsesNonExemptEncryption</key><false/>
  <key>UILaunchScreen</key><dict><key>UIColorName</key><string>Fond</string></dict>
  <key>UIRequiresFullScreen</key><true/>
  <key>UIStatusBarHidden</key><true/>
  <key>UIViewControllerBasedStatusBarAppearance</key><true/>
  <key>UISupportedInterfaceOrientations</key>${arr(o())}
  <key>UISupportedInterfaceOrientations~ipad</key>${arr(o())}
  <key>GCSupportsControllerUserInteraction</key><true/>
</dict>
</plist>
`;
}
const CONF = (g, dbg) => `{
				ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
				CODE_SIGN_STYLE = Automatic;
				CURRENT_PROJECT_VERSION = ${g.code};
				DEVELOPMENT_TEAM = "${/^[A-Z0-9]{10}$/.test(g.equipe || '') ? g.equipe : ''}";
				ENABLE_USER_SCRIPT_SANDBOXING = YES;
				GENERATE_INFOPLIST_FILE = NO;
				INFOPLIST_FILE = Jeu/Info.plist;
				IPHONEOS_DEPLOYMENT_TARGET = ${g.iosMin || '15.0'};
				LD_RUNPATH_SEARCH_PATHS = "$(inherited) @executable_path/Frameworks";
				MARKETING_VERSION = ${g.version};
				PRODUCT_BUNDLE_IDENTIFIER = "${g.idApple || g.id}";
				PRODUCT_NAME = Jeu;
				SDKROOT = iphoneos;
				SUPPORTED_PLATFORMS = "iphoneos iphonesimulator";
				SWIFT_VERSION = 5.0;
				TARGETED_DEVICE_FAMILY = "1,2";
				${dbg ? 'DEBUG_INFORMATION_FORMAT = dwarf;\n\t\t\t\tENABLE_TESTABILITY = YES;\n\t\t\t\tONLY_ACTIVE_ARCH = YES;\n\t\t\t\tSWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG;\n\t\t\t\tSWIFT_OPTIMIZATION_LEVEL = "-Onone";' : 'DEBUG_INFORMATION_FORMAT = "dwarf-with-dsym";\n\t\t\t\tSWIFT_OPTIMIZATION_LEVEL = "-O";\n\t\t\t\tVALIDATE_PRODUCT = YES;'}
			}`;
function pbx(g) {
  const I = n => 'A0000000000000000000' + String(n).padStart(4, '0'), cfg = (id, n, d) => `\t\t${I(id)} = {isa = XCBuildConfiguration; buildSettings = ${CONF(g, d)}; name = ${n}; };\n`;
  return `// !$*UTF8*$!
{
	archiveVersion = 1;
	classes = {};
	objectVersion = 54;
	objects = {
		${I(1)} = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = Jeu.swift; sourceTree = "<group>"; };
		${I(2)} = {isa = PBXFileReference; lastKnownFileType = folder.assetcatalog; path = Assets.xcassets; sourceTree = "<group>"; };
		${I(3)} = {isa = PBXFileReference; lastKnownFileType = folder; path = www; sourceTree = "<group>"; };
		${I(4)} = {isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; };
		${I(5)} = {isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = Jeu.app; sourceTree = BUILT_PRODUCTS_DIR; };
		${I(6)} = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };
		${I(11)} = {isa = PBXBuildFile; fileRef = ${I(1)}; };
		${I(12)} = {isa = PBXBuildFile; fileRef = ${I(2)}; };
		${I(13)} = {isa = PBXBuildFile; fileRef = ${I(3)}; };
		${I(16)} = {isa = PBXBuildFile; fileRef = ${I(6)}; };
		${I(20)} = {isa = PBXGroup; children = (${I(21)}, ${I(22)}); sourceTree = "<group>"; };
		${I(21)} = {isa = PBXGroup; children = (${I(1)}, ${I(2)}, ${I(3)}, ${I(4)}, ${I(6)}); path = Jeu; sourceTree = "<group>"; };
		${I(22)} = {isa = PBXGroup; children = (${I(5)}); name = Products; sourceTree = "<group>"; };
		${I(31)} = {isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (${I(11)}); runOnlyForDeploymentPostprocessing = 0; };
		${I(32)} = {isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (${I(12)}, ${I(13)}, ${I(16)}); runOnlyForDeploymentPostprocessing = 0; };
		${I(40)} = {isa = PBXNativeTarget; buildConfigurationList = ${I(60)}; buildPhases = (${I(31)}, ${I(32)}); buildRules = (); dependencies = (); name = Jeu; productName = Jeu; productReference = ${I(5)}; productType = "com.apple.product-type.application"; };
		${I(50)} = {isa = PBXProject; attributes = {LastUpgradeCheck = 1600; }; buildConfigurationList = ${I(61)}; compatibilityVersion = "Xcode 12.0"; developmentRegion = fr; hasScannedForEncodings = 0; knownRegions = (fr, Base); mainGroup = ${I(20)}; productRefGroup = ${I(22)}; projectDirPath = ""; projectRoot = ""; targets = (${I(40)}); };
		${I(60)} = {isa = XCConfigurationList; buildConfigurations = (${I(70)}, ${I(71)}); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; };
		${I(61)} = {isa = XCConfigurationList; buildConfigurations = (${I(72)}, ${I(73)}); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; };
${cfg(70, 'Debug', true)}${cfg(71, 'Release', false)}		${I(72)} = {isa = XCBuildConfiguration; buildSettings = {CLANG_ENABLE_MODULES = YES; }; name = Debug; };
		${I(73)} = {isa = XCBuildConfiguration; buildSettings = {CLANG_ENABLE_MODULES = YES; }; name = Release; };
	};
	rootObject = ${I(50)};
}
`;
}
const SCHEME = `<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1600" version="1.7">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">REF</BuildActionEntry></BuildActionEntries></BuildAction>
  <LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0">REF</BuildableProductRunnable></LaunchAction>
  <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"></ArchiveAction>
</Scheme>
`.replace(/REF/g, '<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="A00000000000000000000040" BuildableName="Jeu.app" BlueprintName="Jeu" ReferencedContainer="container:Jeu.xcodeproj"></BuildableReference>');
const INFO = '"info" : { "author" : "xcode", "version" : 1 }';
/** www : fichiers (mode natif) ; icon1024 : PNG sans transparence. Renvoie { chemin: Buffer|string }. */
function xcodeProject(g, www, icon1024) {
  if (www['dotnet/dotnet.native.wasm']) g = { ...g, iosMin: '16.4' };      // scripts C# : .NET utilise SIMD, absent avant iOS 16.4
  const out = {
    'Jeu.xcodeproj/project.pbxproj': pbx(g), 'Jeu.xcodeproj/xcshareddata/xcschemes/Jeu.xcscheme': SCHEME, 'Jeu/Jeu.swift': SWIFT, 'Jeu/Info.plist': plist(g),
    // UserDefaults et dates de fichiers ne sont pas lus par l'application ; aucune donnée n'est collectée par MaxyEngine
    'Jeu/PrivacyInfo.xcprivacy': `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>NSPrivacyTracking</key><false/><key>NSPrivacyTrackingDomains</key><array/><key>NSPrivacyCollectedDataTypes</key><array/><key>NSPrivacyAccessedAPITypes</key><array/></dict></plist>\n`,
    'Jeu/Assets.xcassets/Contents.json': `{ ${INFO} }\n`,
    'Jeu/Assets.xcassets/AppIcon.appiconset/Contents.json': `{ "images" : [ { "filename" : "icone.png", "idiom" : "universal", "platform" : "ios", "size" : "1024x1024" } ], ${INFO} }\n`,
    'Jeu/Assets.xcassets/AppIcon.appiconset/icone.png': icon1024,
    'Jeu/Assets.xcassets/Fond.colorset/Contents.json': `{ "colors" : [ { "idiom" : "universal", "color" : { "color-space" : "srgb", "components" : { "red" : "0.051", "green" : "0.059", "blue" : "0.078", "alpha" : "1.000" } } } ], ${INFO} }\n`,
    'Exporter.plist': `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>signingStyle</key><string>automatic</string><key>teamID</key><string>${x(g.equipe || '')}</string><key>uploadSymbols</key><true/></dict></plist>\n`
  };
  for (const [n, d] of Object.entries(www)) out['Jeu/www/' + n] = d;
  return out;
}
/** Commandes xcodebuild (macOS) : simulateur, archive, puis .ipa signé avec l'équipe Apple. */
const buildSteps = (dir, action) => action === 'simulateur'
  ? [['xcodebuild', ['-project', 'Jeu.xcodeproj', '-scheme', 'Jeu', '-configuration', 'Debug', '-sdk', 'iphonesimulator', '-derivedDataPath', 'build', 'CODE_SIGNING_ALLOWED=NO', 'build']]]
  : [['xcodebuild', ['-project', 'Jeu.xcodeproj', '-scheme', 'Jeu', '-configuration', 'Release', '-destination', 'generic/platform=iOS', '-archivePath', 'build/Jeu.xcarchive', '-allowProvisioningUpdates', 'archive']],
    ['xcodebuild', ['-exportArchive', '-archivePath', 'build/Jeu.xcarchive', '-exportOptionsPlist', 'Exporter.plist', '-exportPath', 'ipa', '-allowProvisioningUpdates']]];
module.exports = { xcodeProject, buildSteps };
