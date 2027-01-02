"""Checks a scenery mod folder against the app's rules, using only the standard library.

Run as `python check_scenery.py [--strict] [folder ...]`, or inside Blender as
`blender --background --python check_scenery.py -- [--strict] [folder ...]`.
"""

import base64
import json
import math
import os
import re
import struct
import sys
import urllib.parse
from pathlib import Path

MISSING = object()

JS_SPACE = (
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
    "\u2028\u2029\u202f\u205f\u3000\ufeff"
)
OSM_ID = re.compile(r"(way|relation)/([1-9][0-9]*)")
ABSOLUTE_PATH = re.compile(r"(/|[A-Za-z][A-Za-z0-9+.-]*:)")
AIRPORT = re.compile(r"[A-Za-z0-9]{3,4}")
MODEL_FILE_EXT = re.compile(r".*\.(glb|gltf)", re.IGNORECASE | re.ASCII)


def js_trim(text):
    """Trims the whitespace JavaScript trims, which includes the byte order mark."""
    return text.strip(JS_SPACE)


def js_number_str(value):
    """Formats a number as JavaScript's String(number) does."""
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)
    if math.isnan(value):
        return "NaN"
    if math.isinf(value):
        return "Infinity" if value > 0 else "-Infinity"
    if value == 0:
        return "0"
    sign = "-" if value < 0 else ""
    return sign + _js_positive_digits(abs(value))


def _js_positive_digits(x):
    """Formats a positive finite float the way JavaScript does: fixed for 1e-6 to 1e21, else exponential."""
    mantissa, _, exponent = repr(x).partition("e")
    whole, _, frac = mantissa.partition(".")
    digits = (whole + frac).lstrip("0")
    exp10 = -(len(frac)) + (int(exponent) if exponent else 0)
    trimmed = digits.rstrip("0")
    exp10 += len(digits) - len(trimmed)
    digits = trimmed
    sci = exp10 + len(digits) - 1
    if -6 <= sci < 21:
        return _fixed_digits(digits, exp10)
    mant = digits[0] + ("." + digits[1:] if len(digits) > 1 else "")
    return mant + "e" + ("+" if sci > 0 else "-") + str(abs(sci))


def _fixed_digits(digits, exp10):
    if exp10 >= 0:
        return digits + "0" * exp10
    split = len(digits) + exp10
    if split > 0:
        return digits[:split] + "." + digits[split:]
    return "0." + "0" * (-split) + digits


def js_stringify(value):
    """Formats a JSON value as JavaScript's JSON.stringify does, with no spaces."""
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(js_stringify(item) for item in value) + "]"
    if isinstance(value, dict):
        pairs = (json.dumps(str(key), ensure_ascii=False) + ":" + js_stringify(item) for key, item in value.items())
        return "{" + ",".join(pairs) + "}"
    return _js_primitive(value)


def _js_primitive(value):
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value):
            return "null"
        return js_number_str(value)
    return "null"


def js_shown(value):
    """The value as the app shows it in a message: String() for numbers, JSON.stringify() otherwise."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return js_number_str(value)
    return js_stringify(value)


def _is_number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return not isinstance(value, float) or math.isfinite(value)


def _number_rule(expected, within):
    def test(value):
        return _is_number(value) and within(value)

    return test, expected


def _is_model_file(value):
    if not isinstance(value, str) or MODEL_FILE_EXT.fullmatch(value) is None:
        return False
    return ABSOLUTE_PATH.match(value) is None and "\\" not in value and ".." not in value.split("/")


def _is_model_author(value):
    if not isinstance(value, str):
        return False
    name = js_trim(value)
    return 0 < len(name) <= 60 and not any(mark in name for mark in "\r\n\u2028\u2029")


MODEL_AUTHOR = (_is_model_author, "a text of 1 to 60 characters")
TEXT = (lambda value: isinstance(value, str) and js_trim(value) != "", "text")
DESCRIPTION = (lambda value: isinstance(value, str), "text")
AIRPORT_RULE = (lambda value: isinstance(value, str) and AIRPORT.fullmatch(value) is not None, "3 or 4 letters or digits")
OBJECT = (lambda value: isinstance(value, dict), "an object")
YES_OR_NO = (lambda value: isinstance(value, bool), "true or false")
LIST = (lambda value: isinstance(value, list), "a list")
MODELS = (lambda value: isinstance(value, list) and len(value) > 0, "a non-empty list")
ROLE = (lambda value: isinstance(value, str) and value in ("tower", "cab"), '"tower" or "cab"')
MODEL_FILE = (_is_model_file, "a .glb or .gltf file inside the mod folder")
BUILDING_ID = (
    lambda value: isinstance(value, str) and OSM_ID.fullmatch(value) is not None,
    "way/<number> or relation/<number>",
)
NUMBER = _number_rule("a number", lambda value: True)
SCALE = _number_rule("a number above 0", lambda value: value > 0)
LATITUDE = _number_rule("a number from -90 to 90", lambda value: abs(value) <= 90)
LONGITUDE = _number_rule("a number from -180 to 180", lambda value: abs(value) <= 180)
FLASHES_PER_MINUTE = _number_rule("a number above 0 and at most 60", lambda value: 0 < value <= 60)


class FieldReader:
    """Reads fields by rule, keeping a message for each that breaks its rule."""

    def __init__(self):
        self.errors = []

    def required(self, rule, field, value):
        """The value, or None with a message kept when it is missing or breaks the rule."""
        test, expected = rule
        if value is not MISSING and test(value):
            return value
        if value is MISSING:
            self.errors.append(f"{field}: missing, must be {expected}")
        else:
            self.errors.append(f"{field}: {js_shown(value)} is not {expected}")
        return None

    def optional(self, rule, field, value, fallback):
        """As required, but a missing value gives fallback without a message."""
        if value is MISSING:
            return fallback
        return self.required(rule, field, value)

    def unique(self, field, values):
        """Keeps a message for each value of field an earlier model already has."""
        for index, value in enumerate(values):
            if value is None or _index_of(values, value) == index:
                continue
            self.errors.append(f"models[{index}].{field}: {js_stringify(value)} is already used by models[{_index_of(values, value)}]")


def _index_of(values, value):
    for index, item in enumerate(values):
        if item == value and isinstance(item, bool) == isinstance(value, bool):
            return index
    return -1


def _refuse_owned(reader, owners, field, building, model):
    owner = owners.get(building)
    if building is None or owner is None or owner == model:
        return
    reader.errors.append(f"{field}: {js_stringify(building)} is already used by models[{owner}]")


def refuse_shared_buildings(reader, replaces, removes):
    """Keeps a message for each building a model names that an earlier model, or removes, names too."""
    owners = {}
    for model, ids in enumerate(replaces):
        if ids is None:
            continue
        for index, building in enumerate(ids):
            _refuse_owned(reader, owners, f"models[{model}].replaces[{index}]", building, model)
            if building is not None and building not in owners:
                owners[building] = model
    if removes is not None:
        for index, building in enumerate(removes):
            _refuse_owned(reader, owners, f"removes[{index}]", building, None)


def _whole_owners(models, removes):
    """What names each building whole: the first model that replaces it, else removes."""
    owners = {}
    for index, model in enumerate(models):
        for building in (model and model["replaces"]) or []:
            owners.setdefault(building, f"models[{index}]")
    for building in removes or []:
        owners.setdefault(building, "removes")
    return owners


def refuse_shared_parts(reader, models, removes):
    """Keeps a message for each part of a building that is also named whole, or at a place already used for it."""
    whole = _whole_owners(models, removes)
    users = {}
    for index, model in enumerate(models):
        for at, part in enumerate((model and model.get("replacesParts")) or []):
            if part is not None and part["id"] is not None:
                _refuse_shared_part(reader, whole, users, (index, at), part)


def _refuse_shared_part(reader, whole, users, position, part):
    index, at = position
    field = f"models[{index}].replacesParts[{at}]"
    shown = js_stringify(part["id"])
    if part["id"] in whole:
        reader.errors.append(f"{field}.id: {shown} is already used whole by {whole[part['id']]}")
    if part["lat"] is None or part["lon"] is None:
        return
    place = f"{shown} at {js_number_str(part['lat'])}, {js_number_str(part['lon'])}"
    if place in users:
        reader.errors.append(f"{field}: {place} is already used by models[{users[place]}]")
    else:
        users[place] = index


def refuse_flashing_material_conflicts(reader, models):
    """Keeps a message for each model whose flashing material differs from the first model's in the same file."""
    owner = {}
    for index, model in enumerate(models):
        if not model or "flashingLight" not in model or model["modelFile"] is None:
            continue
        material = model["flashingLight"].get("material")
        if not material:
            continue
        first = owner.get(model["modelFile"])
        if first is None:
            owner[model["modelFile"]] = (index, material)
        elif first[1] != material:
            reader.errors.append(
                f"models[{index}].flashingLight.material: {js_stringify(material)} differs from the one models[{first[0]}] flashes in the same file"
            )


def read_buildings(reader, field, raw):
    """An optional list of OSM buildings, empty when missing."""
    ids = reader.optional(LIST, field, raw, [])
    if ids is None:
        return None
    return [reader.required(BUILDING_ID, f"{field}[{index}]", item) for index, item in enumerate(ids)]


def read_part(reader, field, raw):
    part = reader.required(OBJECT, field, raw)
    if part is None:
        return None
    return {
        "id": reader.required(BUILDING_ID, f"{field}.id", part.get("id", MISSING)),
        "lat": reader.required(LATITUDE, f"{field}.lat", part.get("lat", MISSING)),
        "lon": reader.required(LONGITUDE, f"{field}.lon", part.get("lon", MISSING)),
    }


def read_parts(reader, field, raw, role):
    """A model's replacesParts, or None when it is missing or bad; a cab may not have it."""
    if raw is MISSING:
        return None
    if role == "cab":
        reader.errors.append(f'{field}: not allowed for a model with the role "cab"')
        return None
    parts = reader.required(LIST, field, raw)
    if parts is None:
        return None
    return [read_part(reader, f"{field}[{index}]", part) for index, part in enumerate(parts)]


def read_takes_snow(reader, field, raw, role):
    """A model's takesSnow, or None when it is missing or bad; neither a tower nor a cab may have it."""
    if raw is MISSING:
        return None
    if role is not None:
        reader.errors.append(f'{field}: not allowed for a model with the role "{role}"')
        return None
    return reader.required(YES_OR_NO, field, raw)


def read_position(reader, field, raw):
    position = reader.required(OBJECT, field, raw)
    if position is None:
        return None
    return {
        "lat": reader.required(LATITUDE, f"{field}.lat", position.get("lat", MISSING)),
        "lon": reader.required(LONGITUDE, f"{field}.lon", position.get("lon", MISSING)),
        "height": reader.optional(NUMBER, f"{field}.height", position.get("height", MISSING), 0),
        "rotation": reader.optional(NUMBER, f"{field}.rotation", position.get("rotation", MISSING), 0),
    }


def read_camera(reader, raw):
    camera = reader.optional(OBJECT, "cameraPosition", raw, None)
    if camera is None:
        return None
    above_ground = reader.optional(NUMBER, "cameraPosition.heightAboveGround", camera.get("heightAboveGround", MISSING), None)
    position = {
        "lat": reader.required(LATITUDE, "cameraPosition.lat", camera.get("lat", MISSING)),
        "lon": reader.required(LONGITUDE, "cameraPosition.lon", camera.get("lon", MISSING)),
        "height": reader.required(NUMBER, "cameraPosition.height", camera.get("height", MISSING)),
        "heading": reader.optional(NUMBER, "cameraPosition.heading", camera.get("heading", MISSING), 0),
    }
    if above_ground is not None:
        position["heightAboveGround"] = above_ground
    return position


def read_flashing_light(reader, field, raw):
    flashing = reader.optional(OBJECT, f"{field}.flashingLight", raw, None)
    if flashing is None:
        return None
    return {
        "material": reader.required(TEXT, f"{field}.flashingLight.material", flashing.get("material", MISSING)),
        "flashesPerMinute": reader.required(
            FLASHES_PER_MINUTE,
            f"{field}.flashingLight.flashesPerMinute",
            flashing.get("flashesPerMinute", MISSING),
        ),
    }


def read_model(reader, field, raw):
    model = reader.required(OBJECT, field, raw)
    if model is None:
        return None
    role = reader.optional(ROLE, f"{field}.role", model.get("role", MISSING), None)
    flashing = read_flashing_light(reader, field, model.get("flashingLight", MISSING))
    author = reader.optional(MODEL_AUTHOR, f"{field}.author", model.get("author", MISSING), None)
    entry = {
        "id": reader.required(TEXT, f"{field}.id", model.get("id", MISSING)),
        "modelFile": reader.required(MODEL_FILE, f"{field}.modelFile", model.get("modelFile", MISSING)),
        "scale": reader.optional(SCALE, f"{field}.scale", model.get("scale", MISSING), 1),
        "position": read_position(reader, f"{field}.position", model.get("position", MISSING)),
        "replaces": read_buildings(reader, f"{field}.replaces", model.get("replaces", MISSING)),
    }
    parts = read_parts(reader, f"{field}.replacesParts", model.get("replacesParts", MISSING), role)
    if parts is not None:
        entry["replacesParts"] = parts
    takes_snow = read_takes_snow(reader, f"{field}.takesSnow", model.get("takesSnow", MISSING), role)
    if takes_snow is not None:
        entry["takesSnow"] = takes_snow
    if role is not None:
        entry["role"] = role
    if author is not None:
        entry["author"] = js_trim(author)
    if flashing is not None:
        entry["flashingLight"] = flashing
    return entry


def _read_header(reader, source):
    description = reader.optional(DESCRIPTION, "description", source.get("description", MISSING), None)
    name = reader.required(TEXT, "name", source.get("name", MISSING))
    author = reader.required(TEXT, "author", source.get("author", MISSING))
    version = reader.required(TEXT, "version", source.get("version", MISSING))
    airport = reader.required(AIRPORT_RULE, "airport", source.get("airport", MISSING))
    header = {
        "name": name,
        "author": author,
        "version": version,
        "airport": airport.upper() if isinstance(airport, str) else airport,
    }
    if description is not None:
        header["description"] = description
    return header


def _read_models(reader, source):
    raw_models = reader.required(MODELS, "models", source.get("models", MISSING))
    if raw_models is None:
        raw_models = []
    models = [read_model(reader, f"models[{index}]", item) for index, item in enumerate(raw_models)]
    reader.unique("id", [model["id"] if model else None for model in models])
    reader.unique("role", [model.get("role") if model else None for model in models])
    return models


def parse_manifest(raw):
    """Checks a manifest's parsed JSON, returning the app's messages and the filled manifest when none."""
    reader = FieldReader()
    source = reader.required(OBJECT, "manifest", raw)
    if source is None:
        return reader.errors, None
    header = _read_header(reader, source)
    models = _read_models(reader, source)
    removes = read_buildings(reader, "removes", source.get("removes", MISSING))
    replaces = [model.get("replaces") if model else None for model in models]
    refuse_shared_buildings(reader, replaces, removes)
    refuse_shared_parts(reader, models, removes)
    refuse_flashing_material_conflicts(reader, models)
    camera = read_camera(reader, source.get("cameraPosition", MISSING))
    if reader.errors:
        return reader.errors, None
    manifest = dict(header, models=models, removes=removes)
    if camera is not None:
        manifest["cameraPosition"] = camera
    return reader.errors, manifest


def check_manifest(raw):
    """Checks the parsed JSON of a manifest, returning the app's messages in the app's order."""
    errors, _ = parse_manifest(raw)
    return errors


# What a damaged file can raise while it is read or checked
FAILURES = (
    KeyError,
    IndexError,
    TypeError,
    ValueError,
    struct.error,
    OSError,
    RecursionError,
    OverflowError,
    AttributeError,
    MemoryError,
)


def _reason(problem):
    """An exception as text; a ValueError's own text is written for the reader."""
    if isinstance(problem, ValueError) and str(problem):
        return str(problem)
    name = type(problem).__name__
    return f"{name}: {problem}" if str(problem) else name


def _reject_constant(name):
    raise ValueError(f"{name} is not JSON")


def read_manifest_file(folder):
    """Reads manifest.json, returning its parsed JSON and the messages for a file the app drops silently."""
    return _guarded_manifest(_read_manifest_json, folder)


def _guarded_manifest(read, folder):
    """Runs a reader of a folder's manifest, turning whatever the file breaks into a message."""
    try:
        return read(folder)
    except FAILURES as problem:
        return None, [f"manifest.json could not be read: {_reason(problem)}"]


def _read_manifest_json(folder):
    path = folder / "manifest.json"
    if not path.is_file():
        return None, ["manifest.json is missing, so the app will not load the mod"]
    raw = path.read_bytes()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return None, ["manifest.json is not valid UTF-8, so the app will not load the mod"]
    if text.startswith("\ufeff"):
        return None, ["manifest.json starts with a byte order mark, so the app will not load the mod"]
    try:
        parsed = json.loads(text, parse_constant=_reject_constant)
    except ValueError:
        return None, ["manifest.json is not valid JSON, so the app will not load the mod"]
    return parsed, []


def read_mod_manifest(folder):
    """Reads and checks manifest.json, returning the filled manifest and the messages that stop the mod."""
    return _guarded_manifest(_checked_manifest, folder)


def _checked_manifest(folder):
    parsed, problems = read_manifest_file(folder)
    if problems:
        return None, problems
    if not isinstance(parsed, dict):
        errors, _ = parse_manifest(parsed)
        return None, errors
    kind = parsed.get("type", MISSING)
    if kind != "scenery" or not isinstance(kind, str):
        if kind is MISSING:
            return None, ['manifest.json has no type "scenery", so the app will not load the mod']
        return None, [f'manifest.json has type {js_shown(kind)}, not "scenery", so the app will not load the mod']
    errors, manifest = parse_manifest(parsed)
    if errors:
        return None, errors
    return manifest, []


def ascii_text(text):
    """The text as plain ASCII on one line, so any console shows it and a name cannot fake or break a line."""
    plain = str(text).encode("ascii", "backslashreplace").decode("ascii")
    return re.sub(r"[\x00-\x1f\x7f]", lambda found: repr(found.group())[1:-1], plain)


MAX_TRIANGLES_TOWER = 60000
MAX_TRIANGLES_OTHER = 150000
MAX_MODEL_BYTES = 5000000
MAX_CAB_BYTES = 10000000
MAX_IMAGE_SIDE = 2048
MAX_MESH_PARTS = 100000
MAX_PRINTED_MESSAGES = 50
MIN_SIZE_METRES = 2.0
MAX_SIZE_METRES = 3000.0
MIN_TOWER_HEIGHT = 10.0
MAX_TOWER_HEIGHT = 200.0
TRIANGLE_MODES = (4, 5, 6)
# A tower's window panes: the dark opaque ones and the see-through ones, one of which the app hides
DARK_GLASS = "cab_glass"
CLEAR_GLASS = "cab_glass_clear"
# The extensions CesiumJS 1.146 draws a model with when the model requires them
DRAWN_EXTENSIONS = (
    "AGI_articulations",
    "CESIUM_mesh_vector",
    "CESIUM_primitive_outline",
    "CESIUM_RTC",
    "EXT_feature_metadata",
    "EXT_implicit_cylinder_region",
    "EXT_implicit_ellipsoid_region",
    "EXT_instance_features",
    "EXT_mesh_features",
    "EXT_mesh_gpu_instancing",
    "EXT_mesh_polygon",
    "EXT_mesh_primitive_edge_visibility",
    "EXT_meshopt_compression",
    "EXT_primitive_voxels",
    "EXT_structural_metadata",
    "EXT_texture_webp",
    "KHR_blend",
    "KHR_draco_mesh_compression",
    "KHR_implicit_shapes",
    "KHR_materials_common",
    "KHR_materials_pbrSpecularGlossiness",
    "KHR_materials_specular",
    "KHR_materials_anisotropy",
    "KHR_materials_clearcoat",
    "KHR_materials_unlit",
    "KHR_mesh_quantization",
    "KHR_mesh_primitive_restart",
    "KHR_meshopt_compression",
    "KHR_techniques_webgl",
    "KHR_texture_basisu",
    "KHR_texture_transform",
    "KHR_gaussian_splatting",
    "KHR_gaussian_splatting_compression_spz_2",
    "WEB3D_quantized_attributes",
)
COMPONENT_TYPES = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
ELEMENT_SHAPES = {
    "SCALAR": (1, 1),
    "VEC2": (1, 2),
    "VEC3": (1, 3),
    "VEC4": (1, 4),
    "MAT2": (2, 2),
    "MAT3": (3, 3),
    "MAT4": (4, 4),
}
MAX_BIN_PADDING = 3
NOT_A_TREE = "the node tree is not a tree"
DRACO_EXTENSION = "KHR_draco_mesh_compression"
MESHOPT_EXTENSIONS = ("EXT_meshopt_compression", "KHR_meshopt_compression")


def _whole(item, key, what, default=None):
    """The number of bytes or elements item holds under key, refusing anything but a whole number of 0 or more."""
    value = item.get(key, default)
    if value is None:
        raise ValueError(f"{what} has no {key}")
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"{what} has {key} {js_shown(value)}, not a whole number of 0 or more")
    return value


def _item(entries, index, owner, kind):
    """The entry owner names by index, refusing an index that does not exist."""
    if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < len(entries):
        raise ValueError(f"{owner} names {kind} {js_shown(index)}, which does not exist")
    if not isinstance(entries[index], dict):
        raise ValueError(f"{kind} {index} is not an object")  # noqa: TRY004 - bad data in a file, which the callers catch as ValueError
    return entries[index]


def _entries(tree, key):
    value = tree.get(key, [])
    return value if isinstance(value, list) else []


class Findings:
    """What the checks of one model found: its printed line, and its errors, warnings and notes."""

    def __init__(self, model_id):
        self.model_id = model_id
        self.line = None
        self.errors = []
        self.warnings = []
        self.notes = []
        self._seen_errors = set()
        self._seen_warnings = set()
        self._seen_notes = set()

    def _keep(self, texts, seen, text):
        if text in seen:
            return
        seen.add(text)
        texts.append(f'Model "{self.model_id}": {text}')

    def error(self, text):
        self._keep(self.errors, self._seen_errors, text)

    def warning(self, text):
        self._keep(self.warnings, self._seen_warnings, text)

    def note(self, text):
        """Keeps something the checker could not look at, which is neither an error nor a warning."""
        self._keep(self.notes, self._seen_notes, text)


def _exact_path(folder, parts):
    """The file at parts under folder when every part matches a directory entry's exact spelling."""
    current = folder
    for part in parts:
        try:
            names = os.listdir(current)
        except OSError:
            return None
        if part not in names:
            return None
        current = current / part
    return current if current.is_file() else None


def resolve_inside(folder, parts):
    """The file at parts under folder and None, or None and what is wrong; parts is None when they lead out of it."""
    if parts is None:
        return None, "leaves the mod folder"
    path = _exact_path(folder, parts)
    if path is None:
        return None, "is missing"
    if folder.resolve() not in path.resolve().parents:
        return None, "leaves the mod folder"
    return path, None


def _plain_parts(relative):
    return [part for part in relative.split("/") if part not in ("", ".")]


def _is_absolute_uri(path):
    return path.startswith("/") or "\\" in path or re.match(r"[A-Za-z][A-Za-z0-9+.-]*:", path) is not None


def _uri_parts(base, uri):
    """The path parts under the mod folder a URI names from the folder at base, or None when it leaves the mod folder."""
    relative = urllib.parse.unquote(uri)
    if _is_absolute_uri(relative):
        return None
    stack = list(base)
    for part in _plain_parts(relative):
        if part != "..":
            stack.append(part)
        elif stack:
            stack.pop()
        else:
            return None
    return stack


def _decode_base64(payload):
    """The bytes of base64 text as a browser reads it: spaces and missing padding allowed, or None when invalid."""
    text = re.sub(rb"[\t\n\f\r ]", b"", payload)
    if len(text) % 4 == 0:
        text = re.sub(rb"={1,2}\Z", b"", text)
    if len(text) % 4 == 1 or re.fullmatch(rb"[A-Za-z0-9+/]*", text) is None:
        return None
    return base64.b64decode(text + b"=" * (-len(text) % 4))


def decode_data_uri(uri):
    """The bytes of a data: URI, or None when it is invalid."""
    header, comma, payload = uri.partition(",")
    if not comma:
        return None
    data = urllib.parse.unquote_to_bytes(payload)
    return _decode_base64(data) if header.lower().endswith(";base64") else data


class ModelFile:
    """A model's JSON tree, with the bytes of its buffers and the read sizes of its images."""

    def __init__(self, folder, base, tree, *, is_glb):
        self.folder = folder
        self.is_glb = is_glb
        self.base = base
        self.tree = tree
        self.buffers = []
        self.images = []
        self.files = {}
        self._view_images = {}
        self._file_images = {}
        self._data_images = {}

    @property
    def total_bytes(self):
        return sum(self.files.values())

    def _external_path(self, uri, findings):
        path, problem = resolve_inside(self.folder, _uri_parts(self.base, uri))
        if path is None:
            findings.error(f'external file "{uri}" {problem}')
        return path

    def read_uri(self, uri, what, findings):
        """The bytes a buffer's URI names, or None with an error kept."""
        if not isinstance(uri, str):
            raise ValueError(f"{what} has a uri that is not text")  # noqa: TRY004 - bad data in a file, which the callers catch as ValueError
        if uri[:5].lower() == "data:":
            data = decode_data_uri(uri)
            if data is None:
                raise ValueError(f"{what} has an invalid data URI")
            return data
        path = self._external_path(uri, findings)
        if path is None:
            return None
        try:
            data = path.read_bytes()
        except OSError as error:
            findings.error(f'external file "{uri}" could not be read: {error}')
            return None
        self.files[path] = len(data)
        return data

    def image_info(self, index, image, findings):
        """An image's (unread format, size), reading each view or file once and keeping no bytes."""
        if image.get("bufferView") is not None:
            return self._view_image_info(index, image, findings)
        return self._uri_image_info(index, image, findings)

    def _view_image_info(self, index, image, findings):
        view = _item(_entries(self.tree, "bufferViews"), image["bufferView"], f"image {index}", "buffer view")
        key = image["bufferView"]
        if key not in self._view_images:
            data = self.buffers[view["buffer"]]
            start = view.get("byteOffset", 0)
            end = start + view["byteLength"]
            self._view_images[key] = None if data is None else _image_info(data[int(start) : int(end)])
        return self._view_images[key]

    def _data_image_info(self, what, uri):
        if uri not in self._data_images:
            data = decode_data_uri(uri)
            if data is None:
                raise ValueError(f"{what} has an invalid data URI")
            self._data_images[uri] = _image_info(data)
        return self._data_images[uri]

    def _file_image_info(self, path, uri, findings):
        if path not in self._file_images:
            try:
                data = path.read_bytes()
            except OSError as error:
                findings.error(f'external file "{uri}" could not be read: {error}')
                self._file_images[path] = None
            else:
                self.files[path] = len(data)
                self._file_images[path] = _image_info(data)
        return self._file_images[path]

    def _uri_image_info(self, index, image, findings):
        what = f"image {index}"
        uri = image.get("uri")
        if not isinstance(uri, str):
            raise ValueError(f"{what} has a uri that is not text")  # noqa: TRY004 - bad data in a file, which the callers catch as ValueError
        if uri[:5].lower() == "data:":
            return self._data_image_info(what, uri)
        path = self._external_path(uri, findings)
        if path is None:
            return None
        return self._file_image_info(path, uri, findings)


def _parse_gltf_json_bytes(data):
    try:
        tree = json.loads(data.decode("utf-8"), parse_constant=_reject_constant)
    except ValueError:
        tree = None
    if not isinstance(tree, dict):
        raise ValueError("is not valid glTF JSON")  # noqa: TRY004 - bad data in a file, which the callers catch as ValueError
    return tree


def _check_glb_header(raw):
    if len(raw) < 12 or raw[:4] != b"glTF":
        raise ValueError("is not a GLB")
    version, declared = struct.unpack("<II", raw[4:12])
    if version != 2:
        raise ValueError(f"is GLB version {version}, not 2")
    if declared != len(raw):
        raise ValueError(f"has {len(raw)} bytes, but its GLB header says {declared}")
    if len(raw) < 20:
        raise ValueError("is not a valid GLB")


def _glb_binary_chunk(raw, offset):
    """The first BIN chunk from offset on, or None when there is none."""
    binary = None
    while offset < len(raw):
        length, kind = struct.unpack("<I4s", raw[offset : offset + 8]) if offset + 8 <= len(raw) else (0, b"")
        end = offset + 8 + length
        if end > len(raw):
            raise ValueError("is not a valid GLB: a chunk runs past the end of the file")
        if kind == b"BIN\x00" and binary is None:
            binary = raw[offset + 8 : end]
        offset = end
    return binary


def parse_glb(raw):
    """Reads a GLB's JSON tree and binary chunk, refusing a broken header or chunk."""
    _check_glb_header(raw)
    json_length, json_type = struct.unpack("<I4s", raw[12:20])
    end = 20 + json_length
    if json_type != b"JSON" or end > len(raw):
        raise ValueError("is not a valid GLB")
    return _parse_gltf_json_bytes(raw[20:end]), _glb_binary_chunk(raw, end)


def _glb_buffer(binary, size, findings):
    if binary is None:
        raise ValueError("buffer 0 has no data: the GLB has no BIN chunk")
    if len(binary) > size + MAX_BIN_PADDING:
        findings.warning(f"the GLB's BIN chunk is {len(binary) - size} bytes longer than buffer 0")
    return binary


def _buffer_data(loaded, binary, index, findings):
    """A buffer's bytes, or None when its file is missing or it has no data of its own."""
    what = f"buffer {index}"
    buffer = _item(_entries(loaded.tree, "buffers"), index, "the model", "buffer")
    size = _whole(buffer, "byteLength", what)
    if "uri" in buffer:
        data = loaded.read_uri(buffer["uri"], what, findings)
    elif index == 0 and loaded.is_glb:
        data = _glb_buffer(binary, size, findings)
    else:
        return None
    if data is not None and len(data) < size:
        raise ValueError(f"{what} holds {len(data)} bytes, fewer than its byteLength of {size}")
    return data


def _meshopt(view):
    """The compressed data a buffer view stands for, or None when it is not compressed."""
    extensions = view.get("extensions") or {}
    for name in MESHOPT_EXTENSIONS:
        if name in extensions:
            return extensions[name]
    return None


def _check_slice(loaded, part, what):
    """Refuses a stretch of a buffer that leaves it, returning the buffer's index."""
    buffer = _item(_entries(loaded.tree, "buffers"), part.get("buffer"), what, "buffer")
    end = _whole(part, "byteOffset", what, 0) + _whole(part, "byteLength", what)
    if end > _whole(buffer, "byteLength", f"buffer {part['buffer']}"):
        raise ValueError(f"{what} lies outside buffer {part['buffer']}")
    return part["buffer"]


def _check_view(loaded, index):
    what = f"buffer view {index}"
    view = _item(_entries(loaded.tree, "bufferViews"), index, "the model", "buffer view")
    needed = _check_slice(loaded, view, what)
    packed = _meshopt(view)
    if packed is not None:
        needed = _check_slice(loaded, packed, what)
    if loaded.buffers[needed] is None and "uri" not in loaded.tree["buffers"][needed]:
        raise ValueError(f"buffer {needed} has no data")


def _element_size(part, what):
    """The bytes one element takes; each column of a matrix starts at a multiple of 4."""
    shape, component = ELEMENT_SHAPES.get(part.get("type")), COMPONENT_TYPES.get(part.get("componentType"))
    if shape is None or component is None:
        raise ValueError(f"{what} has an unknown type or componentType")
    columns, rows = shape
    column = rows * component[1]
    return column if columns == 1 else columns * ((column + 3) // 4 * 4)


def _check_span(tree, part, what, size, count):
    """Refuses count elements of size bytes that leave part's buffer view, worked out without reading them."""
    view = _item(_entries(tree, "bufferViews"), part.get("bufferView"), what, "buffer view")
    offset = _whole(part, "byteOffset", what, 0)
    stride = _whole(view, "byteStride", f"buffer view {part['bufferView']}", size)
    if stride < size:
        raise ValueError(f"{what} has a byteStride of {stride}, less than its element of {size} bytes")
    end = offset + stride * (count - 1) + size if count else offset
    if end > view["byteLength"]:
        raise ValueError(f"{what} lies outside buffer view {part['bufferView']}")


def _check_accessor(tree, index):
    what = f"accessor {index}"
    accessor = _item(_entries(tree, "accessors"), index, "the model", "accessor")
    count = _whole(accessor, "count", what)
    size = _element_size(accessor, what)
    if accessor.get("bufferView") is not None:
        _check_span(tree, accessor, what, size, count)
    sparse = accessor.get("sparse")
    if sparse is not None:
        changed = _whole(sparse, "count", what)
        indices = dict(sparse["indices"], type="SCALAR")
        _check_span(tree, indices, what, _element_size(indices, what), changed)
        _check_span(tree, sparse["values"], what, size, changed)


def _check_node(tree, index):
    what = f"node {index}"
    node = _item(_entries(tree, "nodes"), index, "the model", "node")
    if node.get("mesh") is not None:
        _item(_entries(tree, "meshes"), node["mesh"], what, "mesh")
    for child in node.get("children") or []:
        _item(_entries(tree, "nodes"), child, what, "node")


def _ref_error(errors, entries, index, owner, target, *, slot=None):
    """Keeps an error when owner names an entry that does not exist or is not an object."""
    label = f"{target} {js_shown(index)}"
    if slot is not None:
        label += f" for {slot}"
    if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < len(entries):
        errors.append(f"{owner} names {label}, which does not exist")
    elif not isinstance(entries[index], dict):
        errors.append(f"{target} {index} is not an object")


def _texture_slots(value):
    """Every (slot name, texture index) a material or its extensions name, outside author data under extras."""
    if isinstance(value, dict):
        for key, item in value.items():
            if key != "extras":
                yield from _slot_entries(key, item)
    elif isinstance(value, list):
        for item in value:
            yield from _texture_slots(item)


def _slot_entries(key, item):
    if isinstance(key, str) and key.endswith("Texture") and isinstance(item, dict) and "index" in item:
        yield key, item["index"]
    else:
        yield from _texture_slots(item)


def _primitive_ref_errors(tree, mesh_index, primitive_index, primitive, errors):
    owner = f"mesh {mesh_index} primitive {primitive_index}"
    accessors = _entries(tree, "accessors")
    material = primitive.get("material")
    if material is not None:
        _ref_error(errors, _entries(tree, "materials"), material, owner, "material")
    attributes = primitive.get("attributes")
    if isinstance(attributes, dict):
        for name, accessor in attributes.items():
            _ref_error(errors, accessors, accessor, owner, "accessor", slot=name)
    indices = primitive.get("indices")
    if indices is not None:
        _ref_error(errors, accessors, indices, owner, "accessor", slot="its indices")


def _mesh_ref_errors(tree, index, errors):
    mesh = _item(_entries(tree, "meshes"), index, "the model", "mesh")
    for primitive_index, primitive in enumerate(mesh.get("primitives", [])):
        _primitive_ref_errors(tree, index, primitive_index, primitive, errors)


def _material_ref_errors(tree, index, errors):
    material = _item(_entries(tree, "materials"), index, "the model", "material")
    for slot, texture_index in _texture_slots(material):
        _ref_error(errors, _entries(tree, "textures"), texture_index, f"material {index}", "texture", slot=slot)


def _texture_ref_errors(tree, index, errors):
    texture = _item(_entries(tree, "textures"), index, "the model", "texture")
    if texture.get("sampler") is not None:
        _ref_error(errors, _entries(tree, "samplers"), texture["sampler"], f"texture {index}", "sampler")
    holders = [texture, *(texture.get("extensions") or {}).values()]
    for holder in holders:
        if isinstance(holder, dict) and holder.get("source") is not None:
            _ref_error(errors, _entries(tree, "images"), holder["source"], f"texture {index}", "image")


def _reference_errors(tree):
    """Errors for references to entries that do not exist, across meshes, materials and textures."""
    errors = []
    checks = (("meshes", _mesh_ref_errors), ("materials", _material_ref_errors), ("textures", _texture_ref_errors))
    for key, check in checks:
        for index in range(len(_entries(tree, key))):
            try:
                check(tree, index, errors)
            except ValueError as problem:
                errors.append(str(problem))
    return errors


def _check_references(tree, findings):
    """Keeps an error for each broken reference; True when there are none."""
    errors = _reference_errors(tree)
    for text in errors:
        findings.error(text)
    return not errors


def _check_each(tree, key, check, findings):
    """Runs check on every index of the tree's list key, keeping an error for each it refuses; True when all are sound."""
    sound = True
    for index in range(len(_entries(tree, key))):
        try:
            check(index)
        except ValueError as problem:
            findings.error(str(problem))
            sound = False
    return sound


def _load_images(loaded, findings):
    def load(index):
        loaded.images.append(None)
        image = _item(_entries(loaded.tree, "images"), index, "the model", "image")
        loaded.images[index] = loaded.image_info(index, image, findings)

    _check_each(loaded.tree, "images", load, findings)


def _load_data(loaded, binary, findings):
    """Reads the buffers and images, returning whether the buffers and all that points into them are sound."""
    tree = loaded.tree
    stages = (
        ("buffers", lambda index: loaded.buffers.append(_buffer_data(loaded, binary, index, findings))),
        ("bufferViews", lambda index: _check_view(loaded, index)),
        ("accessors", lambda index: _check_accessor(tree, index)),
        ("nodes", lambda index: _check_node(tree, index)),
    )
    if not all(_check_each(tree, key, check, findings) for key, check in stages):
        return False
    if not _check_references(tree, findings):
        return False
    _load_images(loaded, findings)
    return True


def load_model(folder, path, relative, findings):
    """Reads a model file, returning it, or None when it is damaged, with an error kept for each problem."""
    raw = path.read_bytes()
    is_glb = relative.lower().endswith(".glb")
    try:
        tree, binary = parse_glb(raw) if is_glb else (_parse_gltf_json_bytes(raw), None)
    except ValueError as problem:
        findings.error(f'model file "{relative}" {problem}')
        return None
    loaded = ModelFile(folder, _plain_parts(relative)[:-1], tree, is_glb=is_glb)
    loaded.files[path] = len(raw)
    return loaded if _load_data(loaded, binary, findings) else None


def _identity():
    return [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]


def _matmul(left, right):
    result = [0.0] * 16
    for column in range(4):
        for row in range(4):
            result[column * 4 + row] = sum(left[k * 4 + row] * right[column * 4 + k] for k in range(4))
    return result


def _node_matrix(node):
    """A node's local matrix: its matrix, or translation, rotation and scale composed as T * R * S."""
    if "matrix" in node:
        return [float(value) for value in node["matrix"]]
    tx, ty, tz = [float(value) for value in node.get("translation", [0, 0, 0])]
    qx, qy, qz, qw = [float(value) for value in node.get("rotation", [0, 0, 0, 1])]
    sx, sy, sz = [float(value) for value in node.get("scale", [1, 1, 1])]
    xx, yy, zz = qx * qx, qy * qy, qz * qz
    xy, xz, yz = qx * qy, qx * qz, qy * qz
    wx, wy, wz = qw * qx, qw * qy, qw * qz
    r00, r01, r02 = 1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy)
    r10, r11, r12 = 2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx)
    r20, r21, r22 = 2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy)
    return [
        r00 * sx, r10 * sx, r20 * sx, 0.0,
        r01 * sy, r11 * sy, r21 * sy, 0.0,
        r02 * sz, r12 * sz, r22 * sz, 0.0,
        tx, ty, tz, 1.0,
    ]


def _transform_point(matrix, point):
    x, y, z = point
    return (
        matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
        matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
        matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
    )


def _root_nodes(nodes):
    children = set()
    for node in nodes:
        children.update(node.get("children") or [])
    roots = [index for index in range(len(nodes)) if index not in children]
    if nodes and not roots:
        raise ValueError(NOT_A_TREE)
    return roots


def _scene_roots(tree, nodes):
    scenes = tree.get("scenes")
    if isinstance(scenes, list) and scenes:
        index = tree.get("scene", 0)
        if not isinstance(index, int) or not 0 <= index < len(scenes):
            index = 0
        scene = scenes[index]
        return scene.get("nodes", []) if isinstance(scene, dict) else []
    return _root_nodes(nodes)


def _gpu_instancing(node):
    """Whether the node's copies are drawn through EXT_mesh_gpu_instancing, and whether they carry a SCALE."""
    extensions = node.get("extensions")
    if not isinstance(extensions, dict):
        return False, False
    instanced = "EXT_mesh_gpu_instancing" in extensions
    extension = extensions.get("EXT_mesh_gpu_instancing")
    attributes = extension.get("attributes") if isinstance(extension, dict) else None
    scaled = isinstance(attributes, dict) and "SCALE" in attributes
    return instanced, scaled


def _scene_nodes(tree):
    """Yields (node, world matrix) for every node of the default scene, a parent before its children."""
    nodes = _entries(tree, "nodes")
    roots = _scene_roots(tree, nodes)
    waiting = [(index, _identity()) for index in reversed(roots)]
    reached = set()
    while waiting:
        index, parent = waiting.pop()
        node = _item(nodes, index, "the scene", "node")
        if index in reached:
            raise ValueError(NOT_A_TREE)
        reached.add(index)
        world = _matmul(parent, _node_matrix(node))
        yield node, world
        waiting += [(child, world) for child in reversed(node.get("children") or [])]


def scene_instances(tree):
    """Returns (world matrix, mesh index, skinned, gpu-instanced, scaled copies) for every mesh node in the default scene."""
    instances = []
    for node, world in _scene_nodes(tree):
        instanced, scaled = _gpu_instancing(node)
        if node.get("mesh") is not None:
            skinned = node.get("skin") is not None
            # The joints place a skinned mesh, and the transform of its node counts for nothing
            instances.append((_identity() if skinned else world, node["mesh"], skinned, instanced, scaled))
    return instances


class MissingBuffer(ValueError):
    """Data in an external file that is missing, which has an error of its own."""


class TooManyParts(ValueError):
    """A model drawing more node and primitive pairs than the checker measures."""


def read_accessor(tree, buffers, index):
    """Reads an accessor of a checked model as rows of floats, respecting byteOffset, byteStride and normalized integers."""
    accessor = _item(_entries(tree, "accessors"), index, "a primitive", "accessor")
    if accessor.get("bufferView") is None:
        raise ValueError(f"accessor {index} has no data")
    width = ELEMENT_SHAPES[accessor["type"]][1]
    fmt, size = COMPONENT_TYPES[accessor["componentType"]]
    view = tree["bufferViews"][accessor["bufferView"]]
    data = buffers[view["buffer"]]
    if data is None:
        raise MissingBuffer("its buffer is missing")
    base = int(view.get("byteOffset", 0) + accessor.get("byteOffset", 0))
    stride = int(view.get("byteStride", size * width))
    reader = struct.Struct("<" + fmt * width)
    rows = []
    for row_index in range(int(accessor["count"])):
        values = reader.unpack_from(data, base + row_index * stride)
        rows.append(tuple(_denormalize(value, accessor, fmt) for value in values))
    return rows


def _denormalize(value, accessor, fmt):
    if not accessor.get("normalized"):
        return float(value)
    if fmt == "B":
        return value / 255.0
    if fmt == "H":
        return value / 65535.0
    if fmt == "I":
        return value / 4294967295.0
    if fmt == "b":
        return max(value / 127.0, -1.0)
    if fmt == "h":
        return max(value / 32767.0, -1.0)
    return float(value)


def primitive_triangles(primitive, accessors):
    mode = primitive.get("mode", 4)
    if mode not in TRIANGLE_MODES:
        return 0
    index = primitive.get("indices")
    if index is None:
        index = (primitive.get("attributes") or {}).get("POSITION")
    if index is None:
        return 0
    count = int(_item(accessors, index, "a primitive", "accessor")["count"])
    return count // 3 if mode == 4 else max(count - 2, 0)


def _accessor_bounds(accessor):
    """An accessor's min and max corners as its values are read, or None when it has none."""
    corners = accessor.get("min"), accessor.get("max")
    if not all(isinstance(corner, list) and len(corner) >= 3 for corner in corners):
        return None
    fmt = COMPONENT_TYPES[accessor["componentType"]][0]
    return tuple(tuple(_denormalize(value, accessor, fmt) for value in corner[:3]) for corner in corners)


class Unchecked(Exception):
    """Data the checker cannot read though nothing is wrong with it; the text says why."""


def _refuse_unreadable(tree, primitive, name):
    """Raises Unchecked when a primitive's attribute is compressed or sparse."""
    accessor = _item(_entries(tree, "accessors"), primitive["attributes"][name], "a primitive", "accessor")
    packed = DRACO_EXTENSION in (primitive.get("extensions") or {})
    if accessor.get("bufferView") is not None:
        packed = packed or _meshopt(tree["bufferViews"][accessor["bufferView"]]) is not None
    if packed:
        raise Unchecked("compressed")
    if accessor.get("sparse") is not None:
        raise Unchecked("sparse")


def position_bounds(tree, buffers, primitive):
    """The POSITION accessor's minimum and maximum corners, from its min and max or its values."""
    index = primitive["attributes"]["POSITION"]
    bounds = _accessor_bounds(_item(_entries(tree, "accessors"), index, "a primitive", "accessor"))
    if bounds is not None:
        return bounds
    _refuse_unreadable(tree, primitive, "POSITION")
    rows = read_accessor(tree, buffers, index)
    if not all(_is_finite_vector(row, 3) for row in rows):
        raise ValueError("a position is not a finite number")
    if not rows:
        return None
    columns = list(zip(*rows))
    return tuple(min(columns[axis]) for axis in range(3)), tuple(max(columns[axis]) for axis in range(3))


def _box_corners(bounds):
    low, high = bounds
    return [
        (x, y, z)
        for x in (low[0], high[0])
        for y in (low[1], high[1])
        for z in (low[2], high[2])
    ]


class Geometry:
    """What a model's scene draws: its primitives and triangles, and the box around them."""

    def __init__(self):
        self.drawn = []
        self.triangles = 0
        self.low = [math.inf] * 3
        self.high = [-math.inf] * 3
        self.skinned = False
        self.instanced = False
        self.scaled_copies = False
        self.unread = None
        self._bounds = {}

    def bounds_of(self, tree, buffers, primitive):
        """A primitive's own box, read once for each accessor, or None when it has none the checker can read."""
        index = (primitive.get("attributes") or {}).get("POSITION")
        if index is None:
            return None
        if index not in self._bounds:
            try:
                self._bounds[index] = position_bounds(tree, buffers, primitive)
            except Unchecked as reason:
                self.unread = str(reason)
                self._bounds[index] = None
        return self._bounds[index]

    def extend(self, world, bounds):
        for corner in _box_corners(bounds):
            point = _transform_point(world, corner)
            for axis in range(3):
                self.low[axis] = min(self.low[axis], point[axis])
                self.high[axis] = max(self.high[axis], point[axis])

    def size(self, scale):
        """The width, depth and height in metres, all 0 when nothing has a box."""
        if not any(bounds is not None for bounds in self._bounds.values()):
            return 0.0, 0.0, 0.0
        x, y, z = ((high - low) * scale for low, high in zip(self.low, self.high))
        if not _is_finite_vector((x, y, z), 3):
            raise ValueError("its size is not a finite number")
        return x, z, y


def _instance_primitives(tree, instances):
    """Each instance's mesh primitives, refusing a model with more than 100000 node and primitive pairs."""
    meshes = _entries(tree, "meshes")
    lists = []
    total = 0
    for _, mesh_index, _, _, _ in instances:
        primitives = _item(meshes, mesh_index, "the scene", "mesh").get("primitives", [])
        total += len(primitives)
        lists.append(primitives)
    if total > MAX_MESH_PARTS:
        raise TooManyParts(f"draws {total} mesh parts, more than {MAX_MESH_PARTS}")
    return lists


def _mesh_plan(geometry, tree, buffers, primitives):
    """A mesh's triangle count and its drawn primitives with their bounds, worked out once."""
    accessors = _entries(tree, "accessors")
    triangles = 0
    parts = []
    for primitive in primitives:
        if primitive.get("mode", 4) not in TRIANGLE_MODES:
            continue
        geometry.drawn.append(primitive)
        triangles += primitive_triangles(primitive, accessors)
        parts.append((primitive, geometry.bounds_of(tree, buffers, primitive)))
    return triangles, parts


def measure_geometry(tree, buffers):
    """Everything the model's scene draws, working out each mesh once and its bounds for each node."""
    instances = scene_instances(tree)
    lists = _instance_primitives(tree, instances)
    geometry = Geometry()
    plans = {}
    for (world, mesh_index, skinned, instanced, scaled), primitives in zip(instances, lists):
        geometry.skinned = geometry.skinned or skinned
        geometry.instanced = geometry.instanced or instanced
        geometry.scaled_copies = geometry.scaled_copies or scaled
        if mesh_index not in plans:
            plans[mesh_index] = _mesh_plan(geometry, tree, buffers, primitives)
        triangles, parts = plans[mesh_index]
        geometry.triangles += triangles
        for _, bounds in parts:
            if bounds is not None:
                geometry.extend(world, bounds)
    return geometry


def _png_size(data):
    if data[:8] != b"\x89PNG\r\n\x1a\n" or len(data) < 24:
        return None
    return struct.unpack(">II", data[16:24])


def _jpeg_frame(data, index):
    if index + 9 > len(data):
        return None
    height, width = struct.unpack(">HH", data[index + 5 : index + 9])
    return width, height


def _jpeg_size(data):
    if data[:2] != b"\xff\xd8":
        return None
    index = 2
    while index + 4 <= len(data) and data[index] == 0xFF:
        marker = data[index + 1]
        if marker == 0xFF:
            # A marker may have any number of fill bytes before it
            index += 1
            continue
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            return _jpeg_frame(data, index)
        length = struct.unpack(">H", data[index + 2 : index + 4])[0]
        if length < 2:
            return None
        index += 2 + length
    return None


def image_size(data):
    """Width and height from a PNG or JPEG header, or None for another format."""
    return _png_size(data) or _jpeg_size(data)


def _image_name(image, index):
    name = image.get("name")
    return name if isinstance(name, str) and name else f"images[{index}]"


def _unread_format(data):
    """The name of an image format the app draws whose size the checker does not read, or None."""
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WebP"
    return "KTX2" if data[:12] == b"\xabKTX 20\xbb\r\n\x1a\n" else None


def _image_info(data):
    """An image's unread format name and its size from its bytes."""
    unread = _unread_format(data)
    if unread is not None:
        return unread, None
    return None, image_size(data)


def _check_image(name, info, findings):
    unread, size = info
    if unread is not None:
        findings.note(f'image "{name}" size not read: it is {unread}')
        return
    if size is None:
        findings.warning(f'image "{name}" size not read')
    elif max(size) > MAX_IMAGE_SIDE:
        findings.warning(f'image "{name}" is {size[0]} x {size[1]} px, over the 2048 px limit')


def check_images(loaded, findings):
    for index, (image, info) in enumerate(zip(_entries(loaded.tree, "images"), loaded.images)):
        if info is not None:
            _check_image(_image_name(image, index), info, findings)


def unknown_required_extensions(tree):
    """The extensions a model requires that the app's renderer does not have."""
    return [js_shown(name).strip('"') for name in _entries(tree, "extensionsRequired") if name not in DRAWN_EXTENSIONS]


def _used_materials(drawn):
    used = []
    for primitive in drawn:
        index = primitive.get("material")
        if isinstance(index, int) and index not in used:
            used.append(index)
    return used


def _material_name(material, index):
    name = material.get("name")
    return name if isinstance(name, str) and name else f"materials[{index}]"


def tower_material_errors(model_id, tree, drawn):
    materials = _entries(tree, "materials")
    errors = []
    for index in _used_materials(drawn):
        if index < 0 or index >= len(materials) or not isinstance(materials[index], dict):
            continue
        material = materials[index]
        name = _material_name(material, index)
        if material.get("doubleSided") is True:
            errors.append(f'Model "{model_id}": material "{name}" is double-sided')
        mode = material.get("alphaMode", "OPAQUE")
        if mode != "OPAQUE" and not (mode == "BLEND" and name == CLEAR_GLASS):
            errors.append(f'Model "{model_id}": material "{name}" has alphaMode {mode}, not OPAQUE')
    return errors


def _draws_material(tree, node, wanted):
    """Whether the node's mesh has a drawn face of a material of that name."""
    if node.get("mesh") is None:
        return False
    materials = _entries(tree, "materials")
    mesh = _item(_entries(tree, "meshes"), node["mesh"], "the scene", "mesh")
    drawn = [primitive for primitive in mesh.get("primitives", []) if primitive.get("mode", 4) in TRIANGLE_MODES]
    for index in _used_materials(drawn):
        if 0 <= index < len(materials) and isinstance(materials[index], dict) and materials[index].get("name") == wanted:
            return True
    return False


def _holds_node(tree, node, wanted):
    """Whether a node of that name is below the node."""
    nodes = _entries(tree, "nodes")
    waiting = list(node.get("children") or [])
    while waiting:
        child = _item(nodes, waiting.pop(), "the scene", "node")
        if child.get("name") == wanted:
            return True
        waiting += child.get("children") or []
    return False


def _glass_nesting_errors(model_id, tree, nodes):
    """Hiding a node hides all below it, so neither pane may be inside the other."""
    panes = {DARK_GLASS: CLEAR_GLASS, CLEAR_GLASS: DARK_GLASS}
    if not any(node.get("name") in (DARK_GLASS, CLEAR_GLASS) and _holds_node(tree, node, panes[node["name"]]) for node in nodes):
        return []
    return [f'Model "{model_id}": nodes "{DARK_GLASS}" and "{CLEAR_GLASS}" must stand side by side, not one inside the other']


def _glass_count_errors(model_id, nodes):
    """The app finds one node of a name, and hides either glass at times: the dark one also from a camera in the cab."""
    names = [node.get("name") for node in nodes]
    return [
        f'Model "{model_id}": {names.count(name)} nodes are named "{name}", and the app can hide only one'
        for name in (DARK_GLASS, CLEAR_GLASS)
        if names.count(name) > 1
    ]


def tower_glass_errors(model_id, tree):
    """The app hides a tower's see-through glass by its node, and then needs the dark glass in another."""
    nodes = [node for node, _ in _scene_nodes(tree)]
    names = {node["name"] for node in nodes if isinstance(node.get("name"), str)}
    errors = []
    if any(node.get("name") != CLEAR_GLASS and _draws_material(tree, node, CLEAR_GLASS) for node in nodes):
        errors.append(
            f'Model "{model_id}": material "{CLEAR_GLASS}" is on a node that is not named "{CLEAR_GLASS}", so the app cannot hide it'
        )
    if CLEAR_GLASS in names and DARK_GLASS not in names:
        errors.append(f'Model "{model_id}": node "{CLEAR_GLASS}" needs a node "{DARK_GLASS}" beside it')
    return errors + _glass_nesting_errors(model_id, tree, nodes) + _glass_count_errors(model_id, nodes)


def _glows(material):
    factor = material.get("emissiveFactor")
    if not isinstance(factor, list):
        return False
    return any(not (isinstance(value, (int, float)) and not isinstance(value, bool) and value == 0) for value in factor)


def lamp_errors(model_id, tree, model):
    flashing = model.get("flashingLight")
    if not flashing:
        return []
    wanted = flashing.get("material")
    for material in _entries(tree, "materials"):
        if isinstance(material, dict) and material.get("name") == wanted and _glows(material):
            return []
    return [f'Model "{model_id}": no glowing material is named "{wanted}", so nothing flashes']


def _is_finite_vector(values, width):
    return all(math.isfinite(value) for value in values[:width])


def _tangent_vectors_ok(normal, tangent):
    return len(tangent) >= 4 and len(normal) >= 3 and _is_finite_vector(normal, 3) and _is_finite_vector(tangent, 4)


def _sound_tangent(normal, tangent):
    if not _tangent_vectors_ok(normal, tangent):
        return False
    tx, ty, tz, tw = tangent[:4]
    nx, ny, nz = normal[:3]
    length = math.sqrt(tx * tx + ty * ty + tz * tz)
    normal_length = math.sqrt(nx * nx + ny * ny + nz * nz)
    if normal_length == 0 or abs(length - 1) > 0.01:
        return False
    if abs(tx * nx + ty * ny + tz * nz) > 0.02 * length * normal_length:
        return False
    return tw in (1, -1)


def _refuse_unreadable_tangents(tree, primitive):
    for name, shown in (("NORMAL", "the normals are"), ("TANGENT", "the tangents are")):
        try:
            _refuse_unreadable(tree, primitive, name)
        except Unchecked as reason:
            text = "the model is compressed" if str(reason) == "compressed" else f"{shown} {reason}"
            raise Unchecked(text) from None


def _bad_tangent_count(tree, buffers, primitive):
    attributes = primitive.get("attributes") or {}
    if attributes.get("POSITION") is None:
        return 0
    accessors = _entries(tree, "accessors")
    count = int(_item(accessors, attributes["POSITION"], "a primitive", "accessor")["count"])
    if "NORMAL" not in attributes or "TANGENT" not in attributes:
        return count
    _refuse_unreadable_tangents(tree, primitive)
    try:
        normals = read_accessor(tree, buffers, attributes["NORMAL"])
        tangents = read_accessor(tree, buffers, attributes["TANGENT"])
    except MissingBuffer:
        return 0
    except ValueError:
        return count
    if len(normals) != count or len(tangents) != count:
        return count
    return sum(1 for normal, tangent in zip(normals, tangents) if not _sound_tangent(normal, tangent))


def _has_normal_map(tree, primitive):
    materials, index = _entries(tree, "materials"), primitive.get("material")
    if not isinstance(index, int) or not 0 <= index < len(materials) or not isinstance(materials[index], dict):
        return False
    return "normalTexture" in materials[index]


def check_tangents(loaded, drawn, findings):
    bad = 0
    for primitive in drawn:
        if not _has_normal_map(loaded.tree, primitive):
            continue
        try:
            bad += _bad_tangent_count(loaded.tree, loaded.buffers, primitive)
        except Unchecked as reason:
            findings.note(f"tangents not checked: {reason}")
    if bad:
        findings.warning(f"{bad} vertices under a normal map lack a sound tangent")


def _size_notes(geometry, findings):
    if geometry.skinned:
        findings.note("size is approximate: the model is skinned")
    if geometry.instanced:
        findings.note("size and triangles not checked in full: instanced copies are not counted")
    if geometry.unread is not None:
        findings.note(f"size not checked in full: positions without min and max are {geometry.unread}")


def _check_tower_height(height, under_known, over_known, findings):
    if height < MIN_TOWER_HEIGHT and under_known:
        findings.warning(f"tower height {height:.1f} m is under 10 m")
    elif height > MAX_TOWER_HEIGHT and over_known:
        findings.warning(f"tower height {height:.1f} m is over 200 m")


def _check_size(geometry, dimensions, tower, findings):
    _size_notes(geometry, findings)
    if geometry.skinned:
        return
    largest, height = max(dimensions), dimensions[2]
    # What was read is only a lower bound of the size when some of it could not be
    under_known = geometry.unread is None and not geometry.instanced
    over_known = not geometry.scaled_copies
    if largest < MIN_SIZE_METRES and under_known:
        findings.error(f"size {largest:.1f} m is under 2 m")
    elif largest > MAX_SIZE_METRES and over_known:
        findings.error(f"size {largest:.1f} m is over 3000 m")
    if tower:
        _check_tower_height(height, under_known, over_known, findings)


def _measure_model(model, loaded, findings):
    model_id, tree, tower = model["id"], loaded.tree, model.get("role") == "tower"
    try:
        geometry = measure_geometry(tree, loaded.buffers)
    except TooManyParts as problem:
        findings.error(str(problem))
        return
    dimensions = geometry.size(model["scale"])
    shown = " x ".join(f"{metres:.1f}" for metres in dimensions)
    findings.line = f"{model_id}: {shown} m, {geometry.triangles} triangles, {loaded.total_bytes / 1e6:.1f} MB"
    _check_size(geometry, dimensions, tower, findings)
    if tower:
        findings.errors += tower_material_errors(model_id, tree, geometry.drawn)
        findings.errors += tower_glass_errors(model_id, tree)
    limit = MAX_TRIANGLES_TOWER if tower else MAX_TRIANGLES_OTHER
    if geometry.triangles > limit:
        findings.warning(f"{geometry.triangles} triangles, over the {limit} budget")
    findings.errors += lamp_errors(model_id, tree, model)
    check_tangents(loaded, geometry.drawn, findings)


def check_model(folder, model, findings):
    """Checks one model of a mod, keeping its print line, its errors and its warnings in findings."""
    relative = model["modelFile"]
    path, problem = resolve_inside(folder, _plain_parts(relative))
    if path is None:
        findings.error(f'model file "{relative}" {problem}')
        return
    loaded = load_model(folder, path, relative, findings)
    if loaded is None:
        return
    budget = MAX_CAB_BYTES if model.get("role") == "cab" else MAX_MODEL_BYTES
    if loaded.total_bytes > budget:
        findings.warning(f"{loaded.total_bytes / 1e6:.1f} MB, over the {budget // 1000000} MB budget")
    check_images(loaded, findings)
    for name in unknown_required_extensions(loaded.tree):
        findings.error(f"requires the extension {name}, which the app cannot draw")
    _measure_model(model, loaded, findings)


def _guarded_check(folder, model):
    """Checks one model, turning whatever its files break into an error for it."""
    findings = Findings(model["id"])
    try:
        check_model(folder, model, findings)
    except FAILURES as problem:
        findings.error(f'model file "{model["modelFile"]}" could not be read: {_reason(problem)}')
    return findings


def _capped_lines(label, texts, limit):
    shown = texts if limit is None else texts[:limit]
    lines = [f"  {label} {ascii_text(text)}" for text in shown]
    if len(shown) < len(texts):
        lines.append(f"  {label} ... and {len(texts) - len(shown)} more")
    return lines


def check_mod(folder):
    """Checks one mod folder, returning its printed lines and whether it has an error, and a warning."""
    lines = [ascii_text(str(folder))]
    manifest, problems = read_mod_manifest(folder)
    if problems:
        lines += [f"  ERROR {ascii_text(problem)}" for problem in problems]
        return lines, True, False
    found = [_guarded_check(folder, model) for model in manifest["models"]]
    lines += ["  " + ascii_text(findings.line) for findings in found if findings.line]
    groups = (
        ("ERROR", [findings.errors for findings in found], MAX_PRINTED_MESSAGES),
        ("WARNING", [findings.warnings for findings in found], MAX_PRINTED_MESSAGES),
        ("NOTE", [findings.notes for findings in found], None),
    )
    for label, lists, limit in groups:
        for texts in lists:
            lines += _capped_lines(label, texts, limit)
    has_errors = any(findings.errors for findings in found)
    has_warnings = any(findings.warnings for findings in found)
    if not has_errors and not has_warnings:
        lines.append("  OK")
    return lines, has_errors, has_warnings


USAGE = "usage: check_scenery.py [--strict] [folder ...]"


def _inside_blender():
    return "bpy" in sys.modules


def script_args(argv):
    """The checker's arguments: only the words after --, and none inside Blender when there is no --."""
    if "--" in argv:
        return argv[argv.index("--") + 1 :]
    return [] if _inside_blender() else list(argv)


def parse_args(args):
    """Returns (strict, folders), or (None, None) for a bad call."""
    strict = False
    folders = []
    for arg in args:
        if arg == "--strict":
            strict = True
        elif arg.startswith("-"):
            return None, None
        else:
            folders.append(Path(arg))
    return strict, folders


def mods_folder():
    """The app's mods folder beside the script's own parent folder."""
    return Path(__file__).resolve().parent.parent / "mods"


def mod_kind(manifest):
    """The kind of mod the app lists a manifest's parsed JSON as, or None when it drops it."""
    if not isinstance(manifest, dict):
        return None
    kind = manifest.get("type")
    if isinstance(kind, str):
        return kind if kind in ("aircraft", "tower", "scenery") else None
    if "aircraftTypes" in manifest:
        return "aircraft"
    return "tower" if "airports" in manifest else None


def _needs_check(folder):
    """Whether a folder holds a scenery mod, or a manifest the app drops without a word."""
    parsed, problems = read_manifest_file(folder)
    return bool(problems) or mod_kind(parsed) in (None, "tower", "scenery")


ROOT_MANIFEST_MESSAGE = "manifest.json lies directly in the mods folder; the app looks only in its subfolders"
OLD_TOWER_MESSAGE = (
    "This is an old tower mod. The app no longer draws tower mods. "
    "Turn it into a scenery mod that holds only a tower cab: see MODDING.md"
)


def _folder_problem(folder):
    """The error that stands for a whole folder, so nothing else of it is checked, or None."""
    parsed, _ = read_manifest_file(folder)
    return OLD_TOWER_MESSAGE if mod_kind(parsed) == "tower" else None


def _manifest_file(folder):
    """The manifest file directly in folder: exact name, or any letter case on Windows."""
    try:
        names = os.listdir(folder)
    except OSError:
        return None
    if "manifest.json" in names:
        return folder / "manifest.json"
    if sys.platform == "win32":
        for name in names:
            if name.lower() == "manifest.json":
                return folder / name
    return None


def _child_folders(entries):
    children = []
    for entry in entries:
        if entry.name.startswith(".") or entry.name == "tower-positions":
            continue
        try:
            if entry.is_dir(follow_symlinks=True):
                children.append(Path(entry.path))
        except OSError:
            continue
    return children


def _scan_mods(mods):
    """Every folder under mods holding a manifest the app looks for, each real folder once."""
    found = []
    visited = set()
    pending = [mods]
    while pending:
        current = pending.pop()
        real = os.path.realpath(current)
        if real in visited:
            continue
        visited.add(real)
        try:
            with os.scandir(current) as scan:
                entries = sorted(scan, key=lambda entry: entry.name)
        except OSError:
            continue
        if current != mods and _manifest_file(current) is not None and _needs_check(current):
            found.append(current)
        pending.extend(reversed(_child_folders(entries)))
    return sorted(found)


def find_mods(mods):
    """Every folder to check under mods, and whether a manifest lies directly in mods itself."""
    manifest = _manifest_file(mods)
    direct = manifest is not None and manifest.is_file()
    return _scan_mods(mods), direct


def _target_folders(folders):
    """Returns ((folder, direct error or None) targets, or (None, message) for a bad call or none found)."""
    if folders:
        for folder in folders:
            if not folder.is_dir():
                return None, f"{USAGE}\nnot a folder: {ascii_text(str(folder))}"
        return [(folder, _folder_problem(folder)) for folder in folders], None
    mods = mods_folder()
    found, direct = find_mods(mods) if mods.is_dir() else ([], False)
    targets = [(mods, ROOT_MANIFEST_MESSAGE)] if direct else []
    targets += [(folder, _folder_problem(folder)) for folder in found]
    if not targets:
        return None, "no scenery mod found"
    return targets, None


def _report(targets, strict):
    failing = False
    for folder, direct_problem in targets:
        if direct_problem is None:
            lines, error, warning = check_mod(folder)
        else:
            lines, error, warning = [ascii_text(str(folder)), f"  ERROR {ascii_text(direct_problem)}"], True, False
        print("\n".join(lines))
        failing = failing or error or (strict and warning)
    return failing


def main(argv=None):
    """Runs the checker, returning the process exit code."""
    args = script_args(sys.argv[1:] if argv is None else argv)
    strict, folders = parse_args(args)
    if strict is None:
        print(USAGE, file=sys.stderr)
        return 2
    targets, problem = _target_folders(folders)
    if targets is None:
        print(problem, file=sys.stderr)
        return 2
    return 1 if _report(targets, strict) else 0


if __name__ == "__main__":
    sys.exit(main())
