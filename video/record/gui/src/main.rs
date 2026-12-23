//! Films IntuiGUI at the machine.
//!
//!     film-intuigui live <out dir> <program.ngc> <G54 Z>   on a LinuxCNC that listens
//!     film-intuigui scan <out dir> <scan.json>             changing a scanned part (mock lathe)

#[path = "../../film.rs"]
mod film;

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use egui::vec2;
use egui_kittest::kittest::Queryable;
use egui_kittest::Harness;
use film::{Film, FPS};
use intuigui_app::{design, IntuiGui};
use intuigui_backend_linuxcnc::{LinuxCnc, LinuxCncConfig};
use intuigui_backend_mock::{MockConfig, MockLathe};
use intuigui_controller::Controller;
use intuigui_protocol::{Command, OperatingMode, ProgramState};

/// Seconds of the machine's time per second of film while the program runs.
const SPEED_UP: f64 = 12.0;

fn film(controller: Box<dyn Controller>, programs: &Path, out: &str) -> Film<IntuiGui> {
    let mut gui = IntuiGui::new(controller);
    gui.machine.set_program_dir(programs.to_path_buf());
    let h = Harness::builder()
        .with_size(vec2(1280.0, 720.0))
        .with_pixels_per_point(2.0)
        .with_step_dt(1.0 / FPS)
        .with_context_setup(|ctx| {
            design::install(ctx);
            intuicam_theme::set_preference(ctx, intuicam_theme::Preference::Dark);
        })
        .with_theme(egui::Theme::Dark)
        .with_render_cursor(false)
        .wgpu()
        .build_ui_state(|ui, app: &mut IntuiGui| app.ui(ui), gui);
    let mut f = Film::new(h, PathBuf::from(out));
    f.run(0.2);
    f
}

fn state(f: &mut Film<IntuiGui>) -> ProgramState {
    let c = f.h.state_mut().machine.controller_mut();
    c.status().expect("status").program_state
}

fn shown(f: &mut Film<IntuiGui>, label: &str) {
    f.wait(label, 60, |h| h.query_all_by_label_contains(label).next().is_some());
}

fn live(out: &str, ngc: &Path, g54_z: &str) {
    let bin = std::env::var_os("LINUXCNC_DIR").map(|d| PathBuf::from(d).join("bin"));
    let c = LinuxCnc::connect(&LinuxCncConfig { linuxcnc_bin: bin, ..LinuxCncConfig::default() })
        .unwrap_or_else(|e| panic!("connect: {e}"));
    let mut f = film(Box::new(c), ngc.parent().expect("folder"), out);

    // switching on: each blue button leads to the next
    f.begin("start");
    f.run(0.4);
    for (button, then) in [
        ("Reset emergency stop", "Switch on"),
        ("Switch on", "Home all axes"),
        ("Home all axes", "Ready"),
    ] {
        f.mark(button, button);
        f.click(button);
        shown(&mut f, then);
        f.run(0.3);
    }
    f.run(0.8);
    f.end();

    for cmd in [
        Command::SetMode(OperatingMode::ManualDataInput),
        Command::ManualDataInput(format!("G10 L2 P1 X0 Z{g54_z}")),
    ] {
        let c = f.h.state_mut().machine.controller_mut();
        c.command(&cmd).unwrap_or_else(|e| panic!("{e}"));
        std::thread::sleep(Duration::from_millis(500));
    }

    f.begin("tools");
    f.click("Tools");
    f.run(1.5);
    f.end();

    f.begin("run");
    f.click("Program");
    let name = ngc.file_name().and_then(|n| n.to_str()).expect("name").to_string();
    f.click(&name);
    f.run(0.5);
    f.mark("run", "Run program");
    f.click("Run program");
    // the machine works in real time: a frame each time SPEED_UP / FPS seconds have passed
    let (t0, mut n) = (Instant::now(), 0u32);
    let mut started = false;
    loop {
        f.frame();
        n += 1;
        let due = t0 + Duration::from_secs_f64(f64::from(n) * SPEED_UP / f64::from(FPS));
        while Instant::now() < due {
            let s = state(&mut f);
            started |= s != ProgramState::Idle;
            // the program stops for a tool change by hand
            if s == ProgramState::Paused && f.find("Continue").is_some() {
                let c = f.h.state_mut().machine.controller_mut();
                c.command(&Command::Resume).unwrap_or_else(|e| panic!("{e}"));
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        if started && state(&mut f) == ProgramState::Idle {
            break;
        }
        assert!(t0.elapsed().as_secs() < 900, "the program did not end");
    }
    f.run(0.7);
    f.end();
    let errors: Vec<_> = f.h.state().machine.log().entries().to_vec();
    println!("messages: {errors:?}");

    f.begin("twin");
    f.click("3D twin");
    f.run(1.5);
    f.end();
    f.finish();
}

fn scan(out: &str, scan: &Path) {
    let mut lathe = MockLathe::new(MockConfig::modulathe_v2());
    for c in [Command::ResetEmergencyStop, Command::PowerOn, Command::HomeAll] {
        lathe.command(&c).unwrap_or_else(|e| panic!("{e}"));
    }
    let mut f = film(Box::new(lathe), scan.parent().expect("folder"), out);
    f.click("Program");
    f.click(scan.file_name().and_then(|n| n.to_str()).expect("name"));
    shown(&mut f, "Say how the part is held.");
    let field = |f: &mut Film<IntuiGui>, label: &str, text: &str| {
        f.type_into(label, text);
        if f.find("Done").is_some() {
            f.click("Done");
        }
    };
    field(&mut f, "Front face to jaws", "50");
    field(&mut f, "In the jaws", "25");
    f.click("Material");
    f.run(0.2);
    f.h.get_by_label_contains("Carbon steel C45").scroll_to_me();
    f.run(0.3);
    f.click("Carbon steel C45");
    f.click("Held like this");
    f.run(0.3);

    f.begin("change");
    f.run(0.3);
    f.click("Diameter Ø20.0");
    f.run(0.2);
    field(&mut f, "New diameter", "19.6");
    f.click("Change it");
    f.run(0.4);
    f.click("Diameter Ø19.");
    f.click("Add a groove");
    for (label, value) in [("From the front", "8"), ("Width", "4"), ("Down to Ø", "16")] {
        field(&mut f, label, value);
    }
    f.click("Cut this groove");
    f.run(0.8);
    f.click("Toolpath");
    f.run(1.0);
    f.end();
    f.finish();
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let args: Vec<&str> = args.iter().skip(1).map(String::as_str).collect();
    match args.as_slice() {
        ["live", out, ngc, z] => live(out, Path::new(ngc), z),
        ["scan", out, json] => scan(out, Path::new(json)),
        _ => panic!("film-intuigui live <out> <program.ngc> <G54 Z> | scan <out> <scan.json>"),
    }
}
