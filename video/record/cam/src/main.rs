//! Films IntuiCAM planning and simulating the film's part, and writes the part's outline and
//! plan for the film's own pictures (`part.json`).
//!
//!     film-intuicam <out dir> <part.step> <machine id> <tool set id> <material id> <job.json> [<profile.json> <shots.json>]
//!
//! `job.json` holds what the part file does not say: `threads` by their names (`M20x1.5`) and
//! whether to `part_off_separately`. Without a scanned profile and a shot list only the part is written.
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
use intuicam_cam::ThreadRequest;
use intuicam_tooling::{builtin_materials, MachineProfile, Material, MetricThread, ToolLibrary};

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
fn write_part(step: &Path, n: &Names, wishes: &serde_json::Value, out: &Path) {
    let bytes = std::fs::read(step).expect("part file");
    let model = intuicam_io::read_model(&step.to_string_lossy(), &bytes).expect("STEP part");
    let mut job = Job::new(Settings {
        machine: n.machine.clone(),
        tools: n.tools.clone(),
        material: n.material.clone(),
        threads: wishes["threads"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|t| ThreadRequest {
                thread: MetricThread::parse(t.as_str().expect("thread"), false).expect("ISO 965-1 thread"),
                length: None,
            })
            .collect(),
        part_off_separately: wishes["part_off_separately"] == true,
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
        "stock_radius": plan.workpiece.stock_radius, "chuck_face": plan.workpiece.chuck_face, "thread_zones": plan.thread_zones, "cycle_time_s": plan.cycle_time_s,
        "program_lines": lines,
        "findings": plan.warnings,
        "machine": {"name": n.machine.name, "stations": n.machine.tool_changer.stations(),
                    "power_kw": n.machine.spindle_power_kw, "max_rpm": n.machine.max_rpm},
    });
    std::fs::write(out.join("part.json"), v.to_string()).expect("part.json");
}

/// A file let go over the window.
#[derive(Debug)]
struct Dropped(PathBuf);

impl egui::DroppedFile for Dropped {
    fn path(&self) -> &Path {
        &self.0
    }
    fn bytes(&self) -> Result<Vec<u8>, String> {
        std::fs::read(&self.0).map_err(|e| e.to_string())
    }
}

fn app() -> Film<IntuiCamApp> {
    let h = Harness::builder()
        .with_size(SIZE)
        .with_pixels_per_point(2.0)
        .with_step_dt(1.0 / FPS)
        .with_render_cursor(false)
        .with_accessibility_check(false)
        .wgpu()
        .build_eframe(move |cc| {
            let a = IntuiCamApp::new(cc);
            intuicam_theme::set_preference(&cc.egui_ctx, intuicam_theme::Preference::Dark);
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
    let [_, out, step, machine, tools, material, wishes, film @ ..] = args.as_slice() else {
        panic!("film-intuicam <out dir> <part.step> <machine> <tool set> <material> <job.json> [<profile.json> <shots.json>]");
    };
    let (out, step) = (PathBuf::from(out), PathBuf::from(step));
    std::fs::create_dir_all(&out).expect("out dir");
    let n = names(machine, tools, material);
    let wishes = std::fs::read_to_string(wishes).expect("job file");
    write_part(&step, &n, &serde_json::from_str(&wishes).expect("job file"), &out);
    let [profile, shots] = film else { return };

    // the app as a new user finds it; the shots bring the files in
    let mut f = app();
    let files = [("part", step), ("scan", PathBuf::from(profile))];
    let text = std::fs::read_to_string(shots).expect("shot list");
    planned(&mut f);
    f.play(&serde_json::from_str(&text).expect("shot list"), &mut |f, verb, a| match verb {
        "wait for the plan" => planned(f),
        // a file from the desktop, let go over the window
        "drop" => {
            let (_, path) = files.iter().find(|(n, _)| a[0] == *n).expect("part or scan");
            f.h.input_mut().dropped_files.push(std::sync::Arc::new(Dropped(path.clone())));
            f.frame();
        }
        _ => panic!("no step called {verb:?}"),
    });
    f.finish();
}
