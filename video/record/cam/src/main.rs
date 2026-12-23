//! Films IntuiCAM planning and simulating the film's part, and writes the part's outline and
//! plan for the film's own pictures (`part.json`).
//!
//!     film-intuicam <out dir> <part.step> <machine id> <tool set id> <material id> <profile.json>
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
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/scan.rs"]
mod scan;
#[path = "../../../src/IntuiCAM/crates/intuicam-app/src/tips.rs"]
mod tips;

use std::path::{Path, PathBuf};

use app::IntuiCamApp;
use egui::{pos2, vec2, Vec2};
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
    job.set_part("part", model.merged());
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
        "program_lines": lines, "machine": n.machine.name,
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

/// Chooses `item` in the list that now shows `shown`.
fn choose(f: &mut Film<IntuiCamApp>, shown: &str, item: &str) {
    f.click(shown);
    f.run(0.3);
    f.click(item);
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
    let [_, out, step, machine, tools, material, profile] = args.as_slice() else {
        panic!("film-intuicam <out dir> <part.step> <machine> <tool set> <material> <profile.json>");
    };
    let (out, step) = (PathBuf::from(out), PathBuf::from(step));
    std::fs::create_dir_all(&out).expect("out dir");
    let n = names(machine, tools, material);
    write_part(&step, &n, &out);

    let mut f = app(vec![step, PathBuf::from(profile)]);
    if std::env::var_os("FILM_TREE").is_some() {
        println!("{:#?}", f.h.root());
        return;
    }
    shots(&mut f, &n);
    f.finish();
}

/// The speed button's steps from real time, for the playback shots.
fn faster(f: &mut Film<IntuiCamApp>, steps: usize) {
    for _ in 0..steps {
        f.h.key_press(egui::Key::Plus);
        f.h.step();
    }
}

/// Plays the program from its start for `seconds` of film.
fn play(f: &mut Film<IntuiCamApp>, shot: &str, seconds: f32) {
    f.h.key_press(egui::Key::Home);
    f.wait("the start", 20, |_| true);
    f.begin(shot);
    f.run(0.3);
    f.h.key_press(egui::Key::Space);
    f.run(seconds);
    f.end();
    f.h.key_press(egui::Key::Space);
    f.h.step();
}

fn shots(f: &mut Film<IntuiCamApp>, n: &Names) {
    // off camera: the film's tool set; the machine is the app's own first choice
    let shown = Settings::for_new_part();
    if shown.tools.id != n.tools.id {
        choose(f, &shown.tools.name, &n.tools.name);
    }
    if shown.machine.id != n.machine.id {
        choose(f, &shown.machine.name, &n.machine.name);
    }
    planned(f);

    // the STEP file as it opens, turned by hand
    f.click("Part");
    f.run(0.5);
    let middle = f.h.ctx.content_rect().center();
    f.begin("part");
    f.run(0.3);
    f.drag(middle + vec2(-120.0, 40.0), vec2(230.0, -50.0), 1.8);
    f.run(0.4);
    f.end();

    // the material; the plan follows by itself
    f.click("Toolpaths");
    f.move_to(pos2(500.0, 640.0), 0.3);
    f.begin("material");
    f.mark("material", &shown.material.name);
    choose(f, &shown.material.name, &n.material.name);
    f.end();
    planned(f);
    f.begin("plan");
    f.mark("operations", "Operations");
    f.mark("cycle", "Cycle time");
    f.run(0.4);
    let count = f.h.query_all_by_label_contains("\u{b7}  ").count();
    eprintln!("  {count} operations listed");
    for i in 2..=6 {
        let label = format!("{i}. ");
        if f.find(&label).is_some() {
            f.click(&label);
            f.run(0.45);
        }
    }
    f.end();

    f.move_to(pos2(720.0, 790.0), 0.3);
    faster(f, 3);
    play(f, "simulate", 6.5);
    f.click("G-code");
    f.move_to(pos2(720.0, 790.0), 0.3);
    f.mark("verified", "Read back and simulated");
    play(f, "gcode", 3.0);
    f.click("Toolpaths");
    f.click("View: 2D");
    f.wait("the machine in 3D", 60, |h| h.query_by_label_contains("View: 3D").is_some());
    f.run(1.0);
    f.move_to(pos2(720.0, 790.0), 0.3);
    play(f, "machine", 5.0);

    f.click("Scan");
    f.move_to(pos2(720.0, 790.0), 0.3);
    f.begin("scan");
    f.run(1.0);
    f.end();

    // two setups and a thread: the app's first sample
    f.click("Toolpaths");
    f.click("Sample 1");
    planned(f);
    f.click("Part");
    f.run(0.5);
    f.begin("thread");
    f.drag(middle + vec2(-140.0, 60.0), vec2(260.0, -70.0), 1.6);
    f.end();
    f.click("Toolpaths");
    f.begin("setups");
    f.run(0.4);
    f.click("Setup 2");
    f.run(1.2);
    f.end();
}
