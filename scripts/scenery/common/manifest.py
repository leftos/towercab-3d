"""Writes one model into an airport's manifest.json and leaves the others as they are."""

import json
import shutil

ORDER = ("type", "name", "author", "version", "airport", "models", "removes", "cameraPosition")
ROLES = ("tower", "cab")  # the models with a role come first, in this order


def numbers(version):
    """A version's three numbers, which compare in the order of the releases."""
    major, minor, patch = version.split(".")
    return int(major), int(minor), int(patch)


def _place(model):
    """Where a model stands in the manifest: the tower, the cab, then the rest by id."""
    role = model.get("role")
    return ROLES.index(role) if role in ROLES else len(ROLES), model["id"]


def install(folder, airport, glb, entry, **settings):
    """Copies a finished GLB into the airport's mod folder and puts its entry in the manifest.

    entry replaces the one with the same id; every other entry is kept. settings are keys of
    the manifest itself (removes, cameraPosition): give them only from the script that owns
    them. A version never goes down: the higher of the manifest's and the given one stands.
    The file comes out the same whichever model is installed first.
    """
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "manifest.json"
    whole = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if "version" in whole and "version" in settings:
        settings["version"] = max(whole["version"], settings["version"], key=numbers)
    whole = {"type": "scenery", "name": airport, "author": "TowerCab 3D", "version": "1.0.0", "airport": airport, "models": []} | whole
    models = [m for m in whole["models"] if m["id"] != entry["id"]] + [entry]
    whole["models"] = sorted(models, key=_place)
    whole |= settings
    ordered = {key: whole[key] for key in sorted(whole, key=lambda k: ORDER.index(k) if k in ORDER else len(ORDER))}
    if glb.resolve() != (folder / entry["modelFile"]).resolve():
        shutil.copyfile(glb, folder / entry["modelFile"])
    path.write_text(json.dumps(ordered, indent=2) + "\n", encoding="utf-8", newline="\n")


def remove(folder, entry):
    """Takes a model's entry out of the airport's manifest, and its GLB out of the folder. Nothing happens where there is neither."""
    path = folder / "manifest.json"
    whole = json.loads(path.read_text(encoding="utf-8"))
    whole["models"] = [m for m in whole["models"] if m["id"] != entry["id"]]
    path.write_text(json.dumps(whole, indent=2) + "\n", encoding="utf-8", newline="\n")
    (folder / entry["modelFile"]).unlink(missing_ok=True)
