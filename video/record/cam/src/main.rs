//! Films IntuiCAM planning and simulating the film's part, and writes the part's outline and
//! plan for the film's own pictures (`part.json`).
//!
//!     film-intuicam <out dir> <part.step> <machine id> <tool set id> <material id> [<profile.json> <shots.json>]
//!
//! Without a scanned profile and a shot list only the part is written.
//!
//! The app is IntuiCAM's own source, compiled in here unchanged.

#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/app.rs"]
mod app;
#[path = "../../film.rs"]
mod film;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/machine_brep.rs"]
mod machine_brep;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/planning.rs"]
mod planning;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/playback.rs"]
mod playback;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/reader.rs"]
mod reader;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/scan.rs"]
mod scan;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/spacemouse.rs"]
mod spacemouse;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/tips.rs"]
mod tips;

use std::path::{Path, PathBuf};

use app::IntuiCamApp;
use egui::{vec2, Vec2};
use egui_kittest::kittest::Queryable;
use egui_kittest::Harness;
use film::{Film, FPS};
use intuicam_project::{Job, Settings};
use intuicam_tooling::{builtin_materials, MachineProfile, Material, ToolLibrary};

/// The window, in points; drawn at twice that.
const SIZE: Vec2 = vec2(1440.0, 810.0);

struct Names {
    machine: MachineProfile,
    tools: ToolLibrary,
    material: Material,
}

fn names(machine: &str, tools: &str, material: &str) -> Names {
    Names {
        machine: MachineProfile::builtin()
            .into_iter()
            .find(|m| m.id == machine)
            .unwrap_or_else(|| panic!("IntuiCAM has no machine {machine}")),
        tools: ToolLibrary::builtin()
            .into_iter()
            .find(|t| t.id == tools)
            .unwrap_or_else(|| panic!("IntuiCAM has no tool set {tools}")),
        material: builtin_materials()
            .into_iter()
            .find(|m| m.id == material)
            .unwrap_or_else(|| panic!("IntuiCAM has no material {material}")),
    }
}

/// The part's half section and the plan, as IntuiCAM reads and makes them.
fn write_part(step: &Path, n: &Names, out: &Path) {
    let bytes = std::fs::read(step).expect("part file");
    let model = intuicam_io::read_model(&step.to_string_lossy(), &bytes).expect("STEP part");
    let mut job = Job::new(Settings {
        machine: n.machine.clone(),
        tools: n.tools.clone(),
        material: n.material.clone(),
        ..Settings::for_new_part()
    });
    job.set_part_with_faces("part", model.merged(), model.faces.clone());
    let profile = serde_json::to_value(&job.analysis().expect("analysis").profile).expect("profile");
    let finished = serde_json::to_value(&job.finished().expect("finished").profile).ok();
    let plan = job.plan().expect("plan").clone();
    let lines = job.program().expect("program").text.lines().count();
    let operations: Vec<_> = plan
        .operations
        .iter()
        .map(|o| {
            serde_json::json!({"kind": o.kind.label(), "tool": o.tool_number, "tool_name": o.tool_name,
                               "internal": o.internal, "nose_radius": o.nose_radius, "outline": o.outline, "time_s": o.time_s})
        })
        .collect();
    let v = serde_json::json!({
        "profile": profile, "finished": finished, "operations": operations,
        "stock_radius": plan.workpiece.stock_radius, "cycle_time_s": plan.cycle_time_s,
        "program_lines": lines,
        "machine": {"name": n.machine.name, "stations": n.machine.tool_changer.stations(),
                    "power_kw": n.machine.spindle_power_kw, "max_rpm": n.machine.max_rpm},
    });
    std::fs::write(out.join("part.json"), v.to_string()).expect("part.json");
}

fn app(files: Vec<PathBuf>) -> Film<IntuiCamApp> {
    let h = Harness::builder()
        .with_size(SIZE)
        .with_pixels_per_point(2.0)
        .with_step_dt(1.0 / FPS)
        .with_render_cursor(false)
        .with_accessibility_check(false)
        .wgpu()
        .build_eframe(move |cc| {
            let mut a = IntuiCamApp::new(cc);
            intuicam_theme::set_preference(&cc.egui_ctx, intuicam_theme::Preference::Dark);
            for f in &files {
                a.open_path(f);
            }
            a
        });
    let out = PathBuf::from(std::env::args().nth(1).expect("out dir"));
    let mut f = Film::new(h, out);
    f.wait("the safety notice", 60, |h| h.query_by_label("Continue to IntuiCAM").is_some());
    f.click("I ");
    f.click("Continue to IntuiCAM");
    f
}

fn planned(f: &mut Film<IntuiCamApp>) {
    // two looks apart: the app waits a moment after a change before it plans
    f.run(0.5);
    f.wait("the plan", 300, |h| {
        h.query_by_label_contains("Cycle time").is_some()
            && h.query_by_label_contains("lanning").is_none()
    });
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let [_, out, step, machine, tools, material, film @ ..] = args.as_slice() else {
        panic!("film-intuicam <out dir> <part.step> <machine> <tool set> <material> [<profile.json> <shots.json>]");
    };
    let (out, step) = (PathBuf::from(out), PathBuf::from(step));
    std::fs::create_dir_all(&out).expect("out dir");
    let n = names(machine, tools, material);
    write_part(&step, &n, &out);
    let [profile, shots] = film else { return };

    let mut f = app(vec![step, PathBuf::from(profile)]);
    let text = std::fs::read_to_string(shots).expect("shot list");
    planned(&mut f);
    f.play(&serde_json::from_str(&text).expect("shot list"), &mut |f, verb, _| match verb {
        "wait for the plan" => planned(f),
        _ => panic!("no step called {verb:?}"),
    });
    f.finish();
}
