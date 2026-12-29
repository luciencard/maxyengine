# La même scène que natif/coeur/src/main.rs, avec les réglages de Godot les plus proches : une ombre de 2048 sans cascade jusqu'à 100 m, ni MSAA ni effets.
# « foule » : tournée par le chemin le plus rapide depuis GDScript (RenderingServer). « foule_noeuds » : par les nœuds, comme dans un jeu ordinaire.
extends Node3D
var genre := "cubes"; var n := 2000; var images := 600; var chauffe := 90; var capture := ""
var cam: Camera3D; var base: Basis; var image := 0; var dernier := 0; var objets: Array[MeshInstance3D] = []; var rids: Array[RID] = []; var origines: Array[Vector3] = []
var t_image: Array[float] = []; var t_cpu: Array[float] = []; var t_gpu: Array[float] = []; var t_script: Array[float] = []; var dessins := 0; var triangles := 0

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--images="): images = int(a.get_slice("=", 1))
		elif a.begins_with("--capture="): capture = a.get_slice("=", 1)
		elif "-" in a and not a.begins_with("--"): genre = a.get_slice("-", 0); n = int(a.get_slice("-", 1))
	var env := Environment.new(); env.background_mode = Environment.BG_COLOR; env.background_color = Color("cfe2f0"); env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR; env.ambient_light_color = Color("a8b4c0"); env.ambient_light_energy = 0.6; env.tonemap_mode = Environment.TONE_MAPPER_ACES
	var we := WorldEnvironment.new(); we.environment = env; add_child(we)
	var soleil := DirectionalLight3D.new(); add_child(soleil); soleil.look_at_from_position(Vector3.ZERO, Vector3(-0.6, -1, -0.4)); soleil.light_color = Color("fff6e5"); soleil.light_energy = 1.3; soleil.shadow_enabled = true; soleil.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL; soleil.directional_shadow_max_distance = 100.0
	cam = Camera3D.new(); add_child(cam); cam.fov = 60; cam.near = 0.1; cam.far = 1000; base = Basis.from_euler(Vector3(deg_to_rad(-20), 0, 0)); cam.make_current()
	var mat := StandardMaterial3D.new(); mat.albedo_color = Color("b08060"); mat.roughness = 0.8
	var cube := BoxMesh.new(); cube.material = mat; var forme: Mesh = cube
	if genre == "spheres": var s := SphereMesh.new(); s.radial_segments = 100; s.rings = 100; s.material = mat; forme = s
	var sol := MeshInstance3D.new(); sol.mesh = cube; sol.scale = Vector3(120, 1, 120); sol.position = Vector3(0, -0.5, 0); add_child(sol)
	var cote := int(ceil(sqrt(n)))
	for i in n:
		var o := MeshInstance3D.new(); o.mesh = forme; o.position = Vector3((i % cote - cote / 2.0) * 2.2, 0.5, (i / cote - cote / 2.0) * 2.2); add_child(o); objets.append(o); rids.append(o.get_instance()); origines.append(o.position)
	RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true); dernier = Time.get_ticks_usec()

func _process(_d: float) -> void:
	var ici := Time.get_ticks_usec(); var dt := (ici - dernier) / 1000.0; dernier = ici; var v := get_viewport().get_viewport_rid()
	if image > chauffe and image < images + chauffe:
		t_image.append(dt); t_cpu.append(RenderingServer.viewport_get_measured_render_time_cpu(v) + RenderingServer.get_frame_setup_time_cpu()); t_gpu.append(RenderingServer.viewport_get_measured_render_time_gpu(v))
		dessins = int(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)); triangles = int(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
	if image >= images + chauffe: fin(); return
	var s := sin(maxi(0, image - chauffe) / float(images) * TAU); cam.global_transform = Transform3D(Basis(Vector3.UP, s * 0.7) * base, Vector3(0, 18, 46 - s * 1.2))
	if genre == "foule":
		for i in n: RenderingServer.instance_set_transform(rids[i], Transform3D(Basis(Vector3.UP, deg_to_rad(image + i)), origines[i]))
	elif genre == "foule_noeuds":
		for i in n: objets[i].rotation.y = deg_to_rad(image + i)
	if image > chauffe and image < images + chauffe: t_script.append((Time.get_ticks_usec() - ici) / 1000.0)
	image += 1

func mediane(a: Array[float]) -> float: var b := a.duplicate(); b.sort(); return b[b.size() / 2]
func fin() -> void:
	set_process(false)
	if capture != "": await RenderingServer.frame_post_draw; get_viewport().get_texture().get_image().save_png(capture)
	var moy: float = t_image.reduce(func(a, b): return a + b, 0.0) / t_image.size(); var tri := t_image.duplicate(); tri.sort(); tri.reverse(); var k := maxi(1, tri.size() / 100); var bas: float = tri.slice(0, k).reduce(func(a, b): return a + b, 0.0) / k
	print("RESULTAT ", JSON.stringify({ "moteur": "Godot " + Engine.get_version_info().string, "scene": genre + "-" + str(n), "fps": snappedf(1000.0 / moy, 0.1), "low1": snappedf(1000.0 / bas, 0.1), "ms": snappedf(moy, 0.0001), "processeur": snappedf(mediane(t_cpu) + mediane(t_script), 0.0001), "carte": snappedf(mediane(t_gpu), 0.0001), "dessins": dessins, "triangles": triangles, "taille": str(get_viewport().get_visible_rect().size), "gpu": RenderingServer.get_video_adapter_name(), "pilote": RenderingServer.get_current_rendering_driver_name() })); get_tree().quit()
