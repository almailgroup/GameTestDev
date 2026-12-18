# Exports Epic's Game Animation Sample for the web game. Runs inside Unreal Editor, no window:
#
#   UnrealEditor-Cmd.exe <GameAnimationSample.uproject> -run=pythonscript -script=<this file>
#
# (tools\unreal\run-export.ps1 does that.) Settings come from environment variables:
#   GASP_OUT    where to write (default C:\GameDev\unreal-sample\export)
#   GASP_STEPS  any of meshes,anims,data,look (default the first three)
#   GASP_ONLY   only animations whose path contains this text
#   GASP_LIMIT  at most this many animations (0: all)
#
# What it writes:
#   meshes/<name>.fbx        the mannequins (UE4 Mannequin, Manny, Quinn, UEFN Mannequin)
#   anims/<folder>/<name>.fbx every animation sequence, retargeted onto the UE4 mannequin skeleton
#                             (the game's bone names) with the sample's own retargeter
#   anims/<folder>/<name>.json its length, root motion, foot sync markers, curves and notifies
#   look/*.png, look/materials.json  (step "look") the UEFN mannequin's textures, and every
#                             parameter of its materials (its colours)
#   data/*.json               the motion-matching databases (which clips, for what), choosers, and
#                             the traversal montages with their motion-warping windows
#   export-log.txt            what happened
#
# tools/import-ue.mjs then moves the clips onto the game's skeleton.

import json
import os
import time
import traceback

import unreal

OUT = os.environ.get("GASP_OUT", r"C:\GameDev\unreal-sample\export")
STEPS = [s.strip() for s in os.environ.get("GASP_STEPS", "meshes,anims,data").split(",") if s.strip()]
ONLY = os.environ.get("GASP_ONLY", "")
LIMIT = int(os.environ.get("GASP_LIMIT", "0") or "0")

ANIMS = "/Game/Characters/UEFN_Mannequin/Animations"
SRC_MESH = "/Game/Characters/UEFN_Mannequin/Meshes/SKM_UEFN_Mannequin"
DST_MESH = "/Game/Characters/UE4_Mannequin/Meshes/SKM_UE4_Mannequin"
RETARGETER = "/Game/Characters/UE4_Mannequin/Rigs/RTG_UEFN_to_UE4_Mannequin"
MESHES = {
    "UE4_Mannequin": DST_MESH,
    "Manny": "/Game/Characters/UE5_Mannequins/Meshes/SKM_Manny",
    "Quinn": "/Game/Characters/UE5_Mannequins/Meshes/SKM_Quinn",
    "UEFN_Mannequin": SRC_MESH,
}
SUFFIX = "_WebUE4"
BATCH = 40

os.makedirs(OUT, exist_ok=True)
_log = open(os.path.join(OUT, "export-log.txt"), "a", encoding="utf-8")


def say(*parts):
    msg = time.strftime("%H:%M:%S ") + " ".join(str(p) for p in parts)
    _log.write(msg + "\n")
    _log.flush()
    unreal.log(msg)


registry = unreal.AssetRegistryHelpers.get_asset_registry()
lib = unreal.EditorAssetLibrary


def load(path):
    return lib.load_asset(path)


def fbx_options():
    o = unreal.FbxExportOption()
    for name, value in [
        ("ascii", False), ("force_front_x_axis", False), ("vertex_color", False), ("level_of_detail", False),
        ("collision", False), ("export_morph_targets", False), ("export_preview_mesh", False),
        ("map_skeletal_motion_to_root", False), ("export_local_time", True),
    ]:
        try:
            o.set_editor_property(name, value)
        except Exception:
            pass
    return o


def export(obj, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    t = unreal.AssetExportTask()
    t.object = obj
    t.filename = path
    t.automated = True
    t.prompt = False
    t.replace_identical = True
    t.options = fbx_options()
    return unreal.Exporter.run_asset_export_task(t)


def rel_folder(package_path):
    p = str(package_path)
    return p[len(ANIMS):].strip("/") if p.startswith(ANIMS) else p.strip("/")


def anim_meta(a):
    al = unreal.AnimationLibrary
    d = {"name": a.get_name(), "path": a.get_path_name()}
    try:
        d["length"] = al.get_sequence_length(a)
    except Exception:
        try:
            d["length"] = a.get_play_length()
        except Exception:
            pass
    try:
        rate = al.get_frame_rate(a)
        d["fps"] = rate.numerator / max(1, rate.denominator)
    except Exception:
        pass
    for prop, key in [("enable_root_motion", "rootMotion"), ("root_motion_root_lock", "rootLock"), ("rate_scale", "rateScale")]:
        try:
            v = a.get_editor_property(prop)
            d[key] = v if isinstance(v, (bool, int, float)) else str(v)
        except Exception:
            pass
    try:
        d["syncMarkers"] = [{"name": str(m.marker_name), "time": m.time} for m in al.get_animation_sync_markers(a)]
    except Exception as e:
        d["syncMarkersError"] = str(e)
    curves = {}
    try:
        for n in al.get_animation_curve_names(a, unreal.RawCurveTrackTypes.RCT_FLOAT):
            try:
                times, values = al.get_float_keys(a, n)
                curves[str(n)] = {"t": [round(x, 4) for x in times], "v": [round(x, 5) for x in values]}
            except Exception as e:
                curves[str(n)] = {"error": str(e)}
    except Exception as e:
        d["curvesError"] = str(e)
    d["curves"] = curves
    notifies = []
    try:
        for e in al.get_animation_notify_events(a):
            n = {}
            for prop, key in [("notify_name", "name")]:
                try:
                    n[key] = str(e.get_editor_property(prop))
                except Exception:
                    pass
            for prop in ("notify", "notify_state_class"):
                try:
                    obj = e.get_editor_property(prop)
                except Exception:
                    obj = None
                if not obj:
                    continue
                n["class"] = obj.get_class().get_name()
                # motion warping: which target (FrontLedge, BackLedge, BackFloor ...) and how it warps
                try:
                    mod = obj.get_editor_property("root_motion_modifier")
                    if mod:
                        n["warp"] = {"class": mod.get_class().get_name(), **props(mod)}
                except Exception:
                    pass
            try:
                n["track"] = e.get_editor_property("track_index")
            except Exception:
                pass
            try:
                n["time"] = al.get_anim_notify_event_trigger_time(e)
                n["duration"] = al.get_anim_notify_event_duration(e)
            except Exception:
                pass
            notifies.append(n)
    except Exception as e:
        d["notifiesError"] = str(e)
    d["notifies"] = notifies
    return d


def step_meshes():
    for name, path in MESHES.items():
        m = load(path)
        if not m:
            say("mesh missing", path)
            continue
        ok = export(m, os.path.join(OUT, "meshes", name + ".fbx"))
        say("mesh", name, "ok" if ok else "FAILED")


LOOK_TEXTURES = "/Game/Characters/UEFN_Mannequin/Textures"
LOOK_MATERIALS = "/Game/Characters/UEFN_Mannequin/Materials"


def export_texture(tex, path):
    """A texture as a PNG (falls back to whatever the editor's exporter writes)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    t = unreal.AssetExportTask()
    t.object = tex
    t.filename = path
    t.automated = True
    t.prompt = False
    t.replace_identical = True
    for name in ("TextureExporterPNG", "TextureExporterTGA"):
        cls = getattr(unreal, name, None)
        if cls:
            try:
                t.exporter = cls()
                if name.endswith("TGA"):
                    t.filename = path[:-4] + ".tga"
                break
            except Exception:
                pass
    return unreal.Exporter.run_asset_export_task(t), t.filename


def material_params(m):
    """A material or instance's parameters: colours, numbers and textures, with what it's made from."""
    mel = unreal.MaterialEditingLibrary
    d = {"name": m.get_name(), "path": m.get_path_name(), "class": m.get_class().get_name()}
    try:
        d["parent"] = m.get_editor_property("parent").get_path_name()
    except Exception:
        pass
    getters = [
        ("vectors", "get_vector_parameter_names", "get_material_instance_vector_parameter_value", "get_material_default_vector_parameter_value"),
        ("scalars", "get_scalar_parameter_names", "get_material_instance_scalar_parameter_value", "get_material_default_scalar_parameter_value"),
        ("textures", "get_texture_parameter_names", "get_material_instance_texture_parameter_value", "get_material_default_texture_parameter_value"),
    ]
    inst = d["class"].startswith("MaterialInstance")
    for key, names_fn, inst_fn, def_fn in getters:
        out = {}
        try:
            names = getattr(mel, names_fn)(m)
        except Exception as e:
            d[key + "Error"] = str(e)
            continue
        for n in names:
            try:
                v = getattr(mel, inst_fn if inst else def_fn)(m, n)
                if hasattr(v, "r"):
                    v = [v.r, v.g, v.b, v.a]
                elif hasattr(v, "get_path_name"):
                    v = v.get_path_name()
                out[str(n)] = v
            except Exception as e:
                out[str(n)] = "error: " + str(e)
        d[key] = out
    return d


def step_look():
    out = os.path.join(OUT, "look")
    os.makedirs(out, exist_ok=True)
    for a in registry.get_assets_by_path(LOOK_TEXTURES, recursive=True):
        tex = a.get_asset()
        ok, f = export_texture(tex, os.path.join(out, str(a.asset_name) + ".png"))
        say("texture", a.asset_name, "ok" if ok else "FAILED", f)
    mats = []
    for a in registry.get_assets_by_path(LOOK_MATERIALS, recursive=True):
        try:
            mats.append(material_params(a.get_asset()))
        except Exception as e:
            mats.append({"name": str(a.asset_name), "error": str(e)})
    # which material the mesh itself uses
    mesh = load(SRC_MESH)
    used = []
    try:
        for sm in mesh.get_editor_property("materials"):
            mi = sm.get_editor_property("material_interface")
            used.append({"slot": str(sm.get_editor_property("material_slot_name")), "material": mi.get_path_name() if mi else None})
    except Exception as e:
        used.append({"error": str(e)})
    with open(os.path.join(out, "materials.json"), "w", encoding="utf-8") as f:
        json.dump({"mesh": used, "materials": mats}, f, indent=1)
    say("materials", len(mats), "mesh slots", used)


def step_anims():
    assets = registry.get_assets_by_path(ANIMS, recursive=True)
    seqs = [a for a in assets if str(a.asset_class_path.asset_name) == "AnimSequence" and not str(a.asset_name).endswith(SUFFIX)]
    if ONLY:
        seqs = [a for a in seqs if ONLY.lower() in str(a.package_name).lower()]
    seqs.sort(key=lambda a: str(a.package_name))
    if LIMIT:
        seqs = seqs[:LIMIT]
    say("animations to export:", len(seqs))
    src, dst, rtg = load(SRC_MESH), load(DST_MESH), load(RETARGETER)
    if not (src and dst and rtg):
        say("missing retarget assets", bool(src), bool(dst), bool(rtg))
        return
    done = failed = 0
    for i in range(0, len(seqs), BATCH):
        batch = seqs[i:i + BATCH]
        try:
            if i == 0:
                say("retarget call:", unreal.IKRetargetBatchOperation.duplicate_and_retarget.__doc__)
            made = unreal.IKRetargetBatchOperation.duplicate_and_retarget(batch, src, dst, rtg, suffix=SUFFIX)
        except Exception:
            say("retarget failed for batch", i, traceback.format_exc())
            failed += len(batch)
            continue
        by_name = {str(m.asset_name): m for m in made}
        for a in batch:
            name = str(a.asset_name)
            folder = rel_folder(a.package_path)
            base = os.path.join(OUT, "anims", folder.replace("/", os.sep), name)
            try:
                out = by_name.get(name + SUFFIX)
                obj = load(str(out.package_name)) if out else None
                if not obj:
                    raise RuntimeError("no retargeted copy")
                ok = export(obj, base + ".fbx")
                meta = anim_meta(load(str(a.package_name)))
                meta["folder"] = folder
                with open(base + ".json", "w", encoding="utf-8") as f:
                    json.dump(meta, f, indent=1)
                if ok:
                    done += 1
                else:
                    failed += 1
                    say("export failed", name)
            except Exception:
                failed += 1
                say("failed", name, traceback.format_exc())
        # the retargeted copies were only needed for the export: not kept in the project
        for m in made:
            try:
                lib.delete_asset(str(m.package_name))
            except Exception:
                pass
        say("progress", min(i + BATCH, len(seqs)), "/", len(seqs), "exported", done, "failed", failed)
    say("animations done:", done, "failed:", failed)


def props(obj):
    """Every editor property we can read, as text (for data we only need to understand)."""
    out = {}
    for p in dir(obj):
        if p.startswith("_"):
            continue
        try:
            v = obj.get_editor_property(p)
        except Exception:
            continue
        try:
            if isinstance(v, (bool, int, float, str)):
                out[p] = v
            elif isinstance(v, (list, unreal.Array)):
                out[p] = [str(x) for x in v][:500]
            else:
                out[p] = str(v)
        except Exception:
            pass
    return out


def step_data():
    mm = "/Game/Characters/UEFN_Mannequin/Animations/MotionMatchingData"
    tr = "/Game/Characters/UEFN_Mannequin/Animations/Traversal"
    os.makedirs(os.path.join(OUT, "data"), exist_ok=True)
    dbs = {}
    other = {}
    for root in (mm, tr):
        for a in registry.get_assets_by_path(root, recursive=True):
            cls = str(a.asset_class_path.asset_name)
            obj = load(str(a.package_name))
            if not obj:
                continue
            entry = {"class": cls, "props": props(obj)}
            if cls == "PoseSearchDatabase":
                clips = []
                for prop in ("animation_assets", "database_animation_assets"):
                    try:
                        for item in obj.get_editor_property(prop):
                            c = {}
                            for k in ("animation_asset", "sequence", "enabled", "mirror_option", "sampling_range", "b_enabled"):
                                try:
                                    v = item.get_editor_property(k)
                                    c[k] = v.get_path_name() if hasattr(v, "get_path_name") else str(v)
                                except Exception:
                                    pass
                            clips.append(c)
                        break
                    except Exception:
                        continue
                entry["clips"] = clips
                dbs[str(a.asset_name)] = entry
            else:
                other[str(a.asset_name)] = entry
    # the traversal montages: the same clips with their motion-warping windows (where the hands and
    # feet are made to meet the ledge), for the mantle, vault and hurdle moves
    montages = {}
    for a in registry.get_assets_by_path(tr, recursive=True):
        if str(a.asset_class_path.asset_name) != "AnimMontage":
            continue
        m = load(str(a.package_name))
        if m:
            meta = anim_meta(m)
            meta["folder"] = rel_folder(a.package_path)
            montages[str(a.asset_name)] = meta
    with open(os.path.join(OUT, "data", "traversal-montages.json"), "w", encoding="utf-8") as f:
        json.dump(montages, f, indent=1)
    say("data: montages", len(montages))
    with open(os.path.join(OUT, "data", "pose-search-databases.json"), "w", encoding="utf-8") as f:
        json.dump(dbs, f, indent=1)
    with open(os.path.join(OUT, "data", "other-assets.json"), "w", encoding="utf-8") as f:
        json.dump(other, f, indent=1)
    say("data: databases", len(dbs), "other", len(other))


say("=== export start", STEPS, "only:", ONLY or "-", "limit:", LIMIT or "-")
for s in STEPS:
    try:
        {"meshes": step_meshes, "anims": step_anims, "data": step_data, "look": step_look}[s]()
    except Exception:
        say("step", s, "failed", traceback.format_exc())
say("=== export end")
