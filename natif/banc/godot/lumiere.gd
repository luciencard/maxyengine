# La pièce témoin (../lumiere/piece.json) dans Godot : -- --gi=rien|sdfgi|voxel --capture=fichier.png
# Rendu linéaire (sans courbe de film) pour retrouver les vraies valeurs. Réglages choisis en faveur de Godot : petites cellules, occultation, toutes les images de convergence.
extends Node3D
var gi := "sdfgi"; var capture := ""; var image := 0; var gpu: Array[float] = []
func couleur(h: String) -> Color: return Color(h)
func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--gi="): gi = a.get_slice("=", 1)
		elif a.begins_with("--capture="): capture = a.get_slice("=", 1)
	var p: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(ProjectSettings.globalize_path("res://") + "../lumiere/piece.json"))
	RenderingServer.environment_set_sdfgi_ray_count(RenderingServer.ENV_SDFGI_RAY_COUNT_128); RenderingServer.environment_set_sdfgi_frames_to_converge(RenderingServer.ENV_SDFGI_CONVERGE_IN_30_FRAMES); RenderingServer.voxel_gi_set_quality(RenderingServer.VOXEL_GI_QUALITY_HIGH)
	var e := Environment.new(); e.background_mode = Environment.BG_COLOR; e.background_color = couleur(p.ciel); e.ambient_light_source = Environment.AMBIENT_SOURCE_BG; e.tonemap_mode = Environment.TONE_MAPPER_LINEAR; e.tonemap_exposure = 0.5
	if gi == "sdfgi": e.sdfgi_enabled = true; e.sdfgi_use_occlusion = true; e.sdfgi_min_cell_size = 0.1; e.sdfgi_read_sky_light = true; e.sdfgi_bounce_feedback = 0.5
	var w := WorldEnvironment.new(); w.environment = e; add_child(w)
	var s := DirectionalLight3D.new(); add_child(s); var d: Array = p.soleil.direction; s.look_at_from_position(Vector3.ZERO, Vector3(d[0], d[1], d[2])); s.light_color = couleur(p.soleil.couleur); s.light_energy = p.soleil.irradiance / PI * 0.921; s.light_angular_distance = 0; s.shadow_enabled = true; s.directional_shadow_max_distance = 20
	var c := Camera3D.new(); add_child(c); var q: Array = p.camera.position; c.position = Vector3(q[0], q[1], q[2]); c.rotation_degrees = Vector3(p.camera.rotation[0], 0, 0); c.fov = p.camera.fov; c.make_current()
	for o in p.objets:
		var m := MeshInstance3D.new(); var t := Vector3(o.taille[0], o.taille[1], o.taille[2]); var mat := StandardMaterial3D.new(); mat.albedo_color = couleur(o.couleur); mat.roughness = 1.0
		if o.forme == "cube": var b := BoxMesh.new(); b.size = t; m.mesh = b
		else: var b := SphereMesh.new(); b.radius = t.x / 2; b.height = t.y; m.mesh = b
		m.mesh.surface_set_material(0, mat); m.position = Vector3(o.position[0], o.position[1], o.position[2]); m.rotation_degrees = Vector3(0, o.ry, 0); m.gi_mode = GeometryInstance3D.GI_MODE_STATIC; add_child(m)
	if gi == "voxel": var v := VoxelGI.new(); v.subdiv = VoxelGI.SUBDIV_256; v.size = Vector3(9, 4.4, 9); v.position = Vector3(0, 1.8, 0); add_child(v); v.bake(); v.data.interior = false; v.data.use_two_bounces = true
	RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true)
func _process(_d: float) -> void:
	image += 1
	if image > 300: gpu.append(RenderingServer.viewport_get_measured_render_time_gpu(get_viewport().get_viewport_rid()))
	if image == 600:
		await RenderingServer.frame_post_draw; get_viewport().get_texture().get_image().save_png(capture); gpu.sort(); print("RESULTAT ", JSON.stringify({ "gi": gi, "carte": gpu[gpu.size() / 2], "taille": str(get_viewport().get_visible_rect().size) })); get_tree().quit()
