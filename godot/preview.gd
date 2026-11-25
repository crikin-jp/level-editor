extends Node3D

const StageLoader = preload("res://stage_loader.gd")

@onready var loader: StageLoader = $Loader
@onready var camera: Camera3D = $Camera
@onready var title_label: Label = $Interface/Panel/Bar/Title
@onready var picker: FileDialog = $Interface/FileDialog


func _ready() -> void:
	picker.file_selected.connect(_open_stage)
	$Interface/Panel/Bar/Open.pressed.connect(func(): picker.popup_centered_ratio(0.75))
	get_viewport().size_changed.connect(_frame_stage)
	_open_stage("res://sample-stage.json")


func _open_stage(path: String) -> void:
	if loader.load_stage(path):
		title_label.text = "%s   ·   %d 個" % [loader.current_stage.get_meta("stage_name"), loader.objects_by_id.size()]
		_frame_stage()
	else:
		var error_dialog: AcceptDialog = $Interface/ErrorDialog
		error_dialog.dialog_text = loader.last_error
		error_dialog.popup_centered()


func _frame_stage() -> void:
	if not is_instance_valid(loader.current_stage):
		return
	# Project all eight corners into camera space, including rotated geometry.
	var bounds := AABB()
	var has_bounds := false
	var view_basis := camera.global_transform.basis
	var inv_view := view_basis.inverse()
	for child in loader.objects_by_id.values():
		var object: Node3D = child
		var size: Dictionary = object.get_meta("stage_object").size
		for side_x in [-0.5, 0.5]:
			for side_y in [0.0, 1.0]:
				for side_z in [-0.5, 0.5]:
					var local := Vector3(size.x * side_x, size.y * side_y, size.z * side_z)
					var corner := inv_view * object.to_global(local)
					bounds = bounds.expand(corner) if has_bounds else AABB(corner, Vector3.ZERO)
					has_bounds = true
	if not has_bounds:
		bounds = AABB(Vector3(-3, -2, -1), Vector3(6, 4, 2))
	var viewport_size := get_viewport().get_visible_rect().size
	var aspect := viewport_size.x / maxf(viewport_size.y, 1.0)
	camera.size = maxf(3.0, maxf(bounds.size.y + 2.0, bounds.size.x / aspect) * 1.16)
	var distance := bounds.size.z * 0.5 + 15.0
	camera.far = maxf(100.0, distance * 2.0)
	camera.position = view_basis * (bounds.get_center() + Vector3.BACK * distance)
