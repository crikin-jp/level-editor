extends Node3D

## ブラウザ版の配置を実行時に読み込む。1単位 = 1m、原点は各物体の底面中央。
signal stage_loaded(stage: Node3D)

@export_file("*.json") var stage_file: String
## キーは typeId、値は底面中央を原点とする Node3D の PackedScene。
@export var scene_registry: Dictionary = {}

var current_stage: Node3D
var objects_by_id: Dictionary = {}
var last_error: String = ""

const TERRAIN := ["ground", "wall", "block", "highland", "platform", "slope"]
const MARKERS := {
	"enemy": ["敵", "#ec755c"], "heal": ["回復", "#78d49b"],
	"collectible": ["収集物", "#fcc94a"], "chest": ["宝箱", "#df9e4f"],
	"start": ["開始", "#56c7b0"], "goal": ["ゴール", "#7cb7ec"],
	"checkpoint": ["チェック", "#e9cd65"], "door": ["扉", "#b282c9"],
	"switch": ["スイッチ", "#aba5de"], "moving_platform": ["可動床", "#799db6"],
	"trap": ["トラップ", "#e38493"]
}


func _ready() -> void:
	if not stage_file.is_empty() and not load_stage(stage_file):
		push_warning(last_error)


func load_stage(path: String) -> bool:
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		last_error = "ファイルを開けません。%s" % path
		return false
	var json := JSON.new()
	if json.parse(file.get_as_text()) != OK:
		last_error = "JSON の %d 行目を読めません。%s" % [json.get_error_line() + 1, json.get_error_message()]
		return false
	return load_document(json.data)


func load_document(document: Variant) -> bool:
	last_error = _validation_error(document)
	if not last_error.is_empty():
		return false

	var next_stage := Node3D.new()
	next_stage.name = "ImportedStage"
	next_stage.set_meta("stage_id", document.id)
	next_stage.set_meta("stage_name", document.name)
	var next_index := {}
	for data in document.objects:
		var object := _build_object(data)
		next_stage.add_child(object, true)
		next_index[data.id] = object

	if is_instance_valid(current_stage):
		remove_child(current_stage)
		current_stage.queue_free()
	current_stage = next_stage
	objects_by_id = next_index
	add_child(current_stage)
	stage_loaded.emit(current_stage)
	return true


func _validation_error(doc: Variant) -> String:
	if not doc is Dictionary or not _has_text(doc, "format") or doc.format != "level-editor":
		return "レベルエディターのステージJSONを選んでください。"
	var version: Variant = doc.get("version")
	if not (version is float or version is int) or version != 1:
		return "このファイル形式またはバージョンには対応していません。"
	if not _has_text(doc, "id") or not _has_text(doc, "name") or not doc.get("objects") is Array:
		return "ステージの ID・名前・配置リストを確認してください。"
	var ids := {}
	for i in doc.objects.size():
		var object: Variant = doc.objects[i]
		var msg: String = "配置物 %d の " % (i + 1)
		if not object is Dictionary:
			return msg + "データを読めません。"
		for key in ["id", "name", "kind", "typeId"]:
			if not _has_text(object, key):
				return msg + "%s が空欄です。" % key
		if ids.has(object.id):
			return msg + "ID が重複しています。"
		ids[object.id] = true
		if not (object.kind in TERRAIN or MARKERS.has(object.kind)):
			return msg + "分類に対応していません。"
		if object.get("layer") not in ["play", "front", "back"] or not object.get("settings") is Dictionary:
			return msg + "レイヤーまたは個別設定を読めません。"
		for key in ["position", "size", "rotation"]:
			if not _valid_vector(object.get(key), key == "size"):
				return msg + "%s の数値を確認してください。" % key
	return ""


func _has_text(data: Dictionary, key: String) -> bool:
	var value: Variant = data.get(key)
	return value is String and not value.strip_edges().is_empty()


func _valid_vector(value: Variant, positive: bool) -> bool:
	if not value is Dictionary:
		return false
	for axis in ["x", "y", "z"]:
		var n: Variant = value.get(axis)
		if not (n is float or n is int) or not is_finite(n):
			return false
	var vector := _vec(value)
	return vector.is_finite() and (not positive or (vector.x > 0 and vector.y > 0 and vector.z > 0))


func _vec(data: Dictionary) -> Vector3:
	return Vector3(data.x, data.y, data.z)


func _build_object(data: Dictionary) -> Node3D:
	var size := _vec(data.size)
	var object: Node3D
	if data.kind in TERRAIN:
		object = _terrain(data.kind, size)
	else:
		object = Marker3D.new()
		var scene: PackedScene = scene_registry.get(data.typeId) as PackedScene
		var content: Node = scene.instantiate() if scene else null
		if content is Node3D:
			# シーンのローカル姿勢を保ち、左向きだけを親の Y 回転で与える。
			var facing := Node3D.new()
			facing.name = "Facing"
			if _faces_left(data.settings):
				facing.rotation.y = PI
			object.add_child(facing)
			content.set_meta("stage_object", data.duplicate(true))
			facing.add_child(content)
		else:
			if content != null:
				content.free()
				push_warning("%s のシーンルートには Node3D が必要です。" % data.typeId)
			_add_marker(object, data, size)

	object.name = String(data.name).validate_node_name()
	object.position = _vec(data.position)
	object.rotation_order = EULER_ORDER_YXZ
	object.rotation_degrees = _vec(data.rotation)
	object.set_meta("stage_object", data.duplicate(true))
	object.add_to_group("stage_" + String(data.kind))
	return object


func _terrain(kind: String, size: Vector3) -> StaticBody3D:
	var body := StaticBody3D.new()
	var model := MeshInstance3D.new()
	model.name = "Model"
	var collider := CollisionShape3D.new()
	collider.name = "Collision"
	if kind == "slope":
		var x := size.x * 0.5
		var z := size.z * 0.5
		var points := PackedVector3Array([
			Vector3(-x, 0, z), Vector3(x, 0, z), Vector3(x, size.y, z),
			Vector3(-x, 0, -z), Vector3(x, 0, -z), Vector3(x, size.y, -z)
		])
		model.mesh = _ramp_mesh(points)
		var shape := ConvexPolygonShape3D.new()
		shape.points = points
		collider.shape = shape
	else:
		var mesh := BoxMesh.new()
		mesh.size = size
		model.mesh = mesh
		var shape := BoxShape3D.new()
		shape.size = size
		collider.shape = shape
		model.position.y = size.y * 0.5
		collider.position = model.position
	var color := Color("#5c805e")
	if kind in ["wall", "block", "platform"]:
		color = Color("#687f83")
	model.material_override = _material(color)
	body.add_child(model)
	body.add_child(collider)
	return body


func _ramp_mesh(points: PackedVector3Array) -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	# Godot draws clockwise front faces. Face groups are front, back, base, wall, incline.
	var triangles := [0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 0, 5, 2, 0, 3, 5]
	for i in range(0, triangles.size(), 3):
		var a := points[triangles[i]]
		var b := points[triangles[i + 1]]
		var c := points[triangles[i + 2]]
		surface.set_normal((c - a).cross(b - a).normalized())
		surface.add_vertex(a)
		surface.add_vertex(b)
		surface.add_vertex(c)
	return surface.commit()


func _add_marker(root: Marker3D, data: Dictionary, size: Vector3) -> void:
	var style: Array = MARKERS[data.kind]
	var mesh_node := MeshInstance3D.new()
	mesh_node.name = "MarkerMesh"
	if data.kind in ["enemy", "collectible", "heal"]:
		var sphere := SphereMesh.new()
		sphere.radial_segments = 8
		sphere.rings = 3
		sphere.radius = 0.5
		sphere.height = 1.0
		mesh_node.mesh = sphere
		mesh_node.scale = size
	else:
		var box := BoxMesh.new()
		box.size = size
		mesh_node.mesh = box
	mesh_node.position.y = size.y * 0.5
	mesh_node.material_override = _material(Color(style[1]))
	root.add_child(mesh_node)
	var label := Label3D.new()
	label.name = "MarkerLabel"
	label.text = style[0]
	if data.kind == "enemy":
		label.text = ("◀ " + label.text) if _faces_left(data.settings) else (label.text + " ▶")
	label.position.y = size.y + 0.18
	label.pixel_size = 0.014
	label.font_size = 29
	label.outline_size = 6
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	root.add_child(label)


func _faces_left(settings: Dictionary) -> bool:
	var facing: Variant = settings.get("facing")
	return facing is String and facing == "left"


func _material(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 0.94
	return material
