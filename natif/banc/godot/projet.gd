# Un projet 3D de MaxyEngine (murs, modèles, images, ciel photo, lumières) dans Godot :
#   -- <dossier du projet> <soleil.json> --capture=fichier.png [--gi=sdfgi|sdfgi-sans-ssao|rien] [--lineaire] [--images=600] [--ciel=ciel16.hdr] [--fixe]
# soleil.json : la ligne SOLEIL de `maxy-natif <projet> --details`, pour que les deux moteurs aient exactement la même lumière.
# Réglages choisis en faveur de Godot : SDFGI fine avec occultation, reflets d'écran, occlusion ambiante, TAA, ombres de 4096.
extends Node3D
var gi := "sdfgi"; var capture := ""; var images := 600; var lineaire := false; var image := 0; var gpu: Array[float] = []; var temps: Array[float] = []; var dernier := 0; var racine := ""; var cache := {}; var cam: Camera3D; var base: Transform3D; var fixe := false; var photo := ""
func v3(a: Array) -> Vector3: return Vector3(float(a[0]), float(a[1]), float(a[2]))
func tex(m: Dictionary, cle: String) -> Texture2D:
	var f: String = m.get(cle, ""); if f == "": return null
	if not cache.has(f): var i := Image.load_from_file(racine + "/" + f); i.generate_mipmaps(cle == "normalMap"); cache[f] = ImageTexture.create_from_image(i)
	return cache[f]
func cube(e: Vector3, motif: float) -> ArrayMesh:      # mêmes faces et mêmes coordonnées que coeur/src/formes.rs
	var s := SurfaceTool.new(); s.begin(Mesh.PRIMITIVE_TRIANGLES); var k := Vector3.ONE if motif <= 0 else e.abs() / motif
	for f in [[Vector3(1,0,0), Vector3(0,0,-1), Vector3(0,1,0), k.z, k.y], [Vector3(-1,0,0), Vector3(0,0,1), Vector3(0,1,0), k.z, k.y], [Vector3(0,1,0), Vector3(1,0,0), Vector3(0,0,-1), k.x, k.z], [Vector3(0,-1,0), Vector3(1,0,0), Vector3(0,0,1), k.x, k.z], [Vector3(0,0,1), Vector3(1,0,0), Vector3(0,1,0), k.x, k.y], [Vector3(0,0,-1), Vector3(-1,0,0), Vector3(0,1,0), k.x, k.y]]:
		for c in [[-.5,-.5], [.5,.5], [.5,-.5], [-.5,-.5], [-.5,.5], [.5,.5]]: s.set_normal(f[0]); s.set_uv(Vector2((c[0] + .5) * f[3], 1 - (c[1] + .5) * f[4])); s.add_vertex(f[0] * .5 + f[1] * c[0] + f[2] * c[1])
	s.generate_tangents(); return s.commit()
func matiere(m: Dictionary) -> StandardMaterial3D:
	var r := StandardMaterial3D.new(); r.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT; r.albedo_color = Color(m.get("color", "#c9ccd4")); r.metallic = float(m.get("metalness", 0)); r.roughness = float(m.get("roughness", .75)); r.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	r.albedo_texture = tex(m, "texture"); var n := tex(m, "normalMap"); if n: r.normal_enabled = true; r.normal_texture = n; r.normal_scale = float(m.get("relief", 1))
	var g := tex(m, "roughnessMap"); if g: r.roughness_texture = g; r.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_GREEN
	return r
func _ready() -> void:
	var a := OS.get_cmdline_user_args(); racine = a[0]; var soleil: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(a[1]))
	for x in a:
		if x.begins_with("--capture="): capture = x.get_slice("=", 1)
		elif x.begins_with("--gi="): gi = x.get_slice("=", 1)
		elif x.begins_with("--images="): images = int(x.get_slice("=", 1))
		elif x.begins_with("--ciel="): photo = x.get_slice("=", 1)
		elif x == "--lineaire": lineaire = true
		elif x == "--fixe": fixe = true
	var p: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(racine + "/project.maxycode")); var d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(racine + "/" + str(p.get("mainScene", "scenes/Main.scene")))); var env: Dictionary = d.environment
	RenderingServer.environment_set_sdfgi_ray_count(RenderingServer.ENV_SDFGI_RAY_COUNT_128); RenderingServer.environment_set_sdfgi_frames_to_converge(RenderingServer.ENV_SDFGI_CONVERGE_IN_30_FRAMES); RenderingServer.directional_shadow_atlas_set_size(4096, false); get_viewport().use_taa = true; get_viewport().positional_shadow_atlas_size = 4096
	var e := Environment.new(); var ciel := Sky.new(); var pano := PanoramaSkyMaterial.new(); pano.panorama = ImageTexture.create_from_image(Image.load_from_file(photo if photo != "" else racine + "/" + str(env.hdri))); ciel.sky_material = pano; e.sky = ciel; e.background_mode = Environment.BG_SKY; e.background_energy_multiplier = float(env.get("hdriIntensity", 1)); e.sky_rotation = Vector3(0, deg_to_rad(float(env.get("hdriRotation", 0))) + PI / 2, 0); e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY; e.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	if lineaire: e.tonemap_mode = Environment.TONE_MAPPER_LINEAR; e.tonemap_exposure = 0.5
	else: e.tonemap_mode = Environment.TONE_MAPPER_ACES
	if gi.begins_with("sdfgi"): e.sdfgi_enabled = true; e.sdfgi_use_occlusion = true; e.sdfgi_min_cell_size = 0.1; e.sdfgi_read_sky_light = true; e.sdfgi_bounce_feedback = 0.5; e.ssao_enabled = gi == "sdfgi"; e.ssr_enabled = true
	var w := WorldEnvironment.new(); w.environment = e; add_child(w)
	var s := DirectionalLight3D.new(); add_child(s); s.look_at_from_position(Vector3.ZERO, v3(soleil.direction)); var c: Array = soleil.couleur; var fort: float = max(c[0], c[1], c[2]); s.light_color = Color(c[0] / fort, c[1] / fort, c[2] / fort).linear_to_srgb(); s.light_energy = fort / PI; s.light_angular_distance = 0; s.shadow_enabled = true; s.directional_shadow_max_distance = 20
	for o in d.objects:
		if o.get("active", true) == false: continue
		var n: Node3D = null
		match o.kind:
			"cube": var m := MeshInstance3D.new(); m.mesh = cube(v3(o.scale), float(o.mesh.get("tile", 0))); m.material_override = matiere(o.mesh); m.gi_mode = GeometryInstance3D.GI_MODE_STATIC; n = m
			"model": var g := GLTFDocument.new(); var t := GLTFState.new(); if g.append_from_file(racine + "/" + str(o.model), t) == OK: n = g.generate_scene(t); for q in n.find_children("*", "MeshInstance3D", true, false): q.gi_mode = GeometryInstance3D.GI_MODE_STATIC
			"light": var l := OmniLight3D.new(); l.light_color = Color(o.light.color); l.light_energy = float(o.light.intensity) / PI; l.omni_range = float(o.light.range); l.omni_attenuation = 2; l.shadow_enabled = o.light.get("shadows", false); n = l
			"camera": cam = Camera3D.new(); cam.fov = float(o.camera.fov); n = cam
		if n: add_child(n); n.position = v3(o.position); var r := v3(o.rotation) * PI / 180; n.basis = Basis(Vector3.RIGHT, r.x) * Basis(Vector3.UP, r.y) * Basis(Vector3.BACK, r.z); n.scale = v3(o.scale)
	cam.make_current(); base = cam.transform; RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true)
func _process(_d: float) -> void:
	image += 1; var ici := Time.get_ticks_usec(); if image > 200: gpu.append(RenderingServer.viewport_get_measured_render_time_gpu(get_viewport().get_viewport_rid())); temps.append((ici - dernier) / 1000.0)
	dernier = ici; if not fixe and image > 200: var t := sin(float(image - 200) / images * TAU); cam.position = base.origin + Vector3(0, 0, -t * 1.2); cam.basis = Basis(Vector3.UP, t * 0.7) * base.basis      # même trajet que maxy-natif
	if image == 200 + images:
		await RenderingServer.frame_post_draw; get_viewport().get_texture().get_image().save_png(capture); gpu.sort(); var m := 0.0; for x in temps: m += x
		temps.sort(); print("RESULTAT ", JSON.stringify({ "moteur": "Godot 4.8", "gi": gi, "fps": 1000.0 * temps.size() / m, "carte": gpu[gpu.size() / 2], "taille": str(get_viewport().get_visible_rect().size) })); get_tree().quit()
