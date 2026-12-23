//! Films IntuiGUI at the machine.
//!
//!     film-intuigui linuxcnc|mock <out dir> <program folder> <shots.json>
//!
//! `linuxcnc` talks to a LinuxCNC that is already running, `mock` to IntuiGUI's stand-in lathe.

#[path = "../../film.rs"]
mod film;

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use egui::vec2;
use egui_kittest::Harness;
use film::{Film, FPS};
use intuigui_app::{design, IntuiGui};
use intuigui_backend_linuxcnc::{LinuxCnc, LinuxCncConfig};
use intuigui_backend_mock::{MockConfig, MockLathe};
use intuigui_controller::Controller;
use intuigui_protocol::{Command, OperatingMode, ProgramState};

fn film(controller: Box<dyn Controller>, programs: &Path, out: &str) -> Film<IntuiGui> {
    let mut gui = IntuiGui::new(controller);
    gui.machine.set_program_dir(programs.to_path_buf());
    let h = Harness::builder()
        .with_size(vec2(1440.0, 810.0))
        .with_pixels_per_point(2.0)
        .with_step_dt(1.0 / FPS)
        .with_context_setup(|ctx| {
            design::install(ctx);
            intuicam_theme::set_preference(ctx, intuicam_theme::Preference::Dark);
        })
        .with_theme(egui::Theme::Dark)
        .with_render_cursor(false)
        .with_accessibility_check(false)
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

fn text(path: &str) -> serde_json::Value {
    let t = std::fs::read_to_string(path).expect("shot list");
    serde_json::from_str(&t).expect("shot list")
}

/// Until the program on the machine has ended: the machine works in real time, so a frame is
/// kept each time `speed_up / FPS` seconds have passed.
fn program(f: &mut Film<IntuiGui>, speed_up: f64) {
    let (t0, mut n, mut started) = (Instant::now(), 0u32, false);
    loop {
        f.frame();
        n += 1;
        let due = t0 + Duration::from_secs_f64(f64::from(n) * speed_up / f64::from(FPS));
        loop {
            let s = state(f);
            started |= s != ProgramState::Idle;
            if started && s == ProgramState::Idle {
                return;
            }
            // the program stops for a tool change by hand
            if s == ProgramState::Paused {
                command(f, &Command::Resume);
            }
            if Instant::now() >= due {
                break;
            }
            std::thread::sleep(Duration::from_millis(15));
        }
        assert!(t0.elapsed().as_secs() < 900, "the program did not end");
    }
}

fn command(f: &mut Film<IntuiGui>, c: &Command) {
    let to = f.h.state_mut().machine.controller_mut();
    to.command(c).unwrap_or_else(|e| panic!("{e}"));
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let [_, lathe, out, folder, shots] = args.as_slice() else {
        panic!("film-intuigui linuxcnc|mock <out dir> <program folder> <shots.json>");
    };
    let controller: Box<dyn Controller> = if lathe == "linuxcnc" {
        let bin = std::env::var_os("LINUXCNC_DIR").map(|d| PathBuf::from(d).join("bin"));
        let config = LinuxCncConfig { linuxcnc_bin: bin, ..LinuxCncConfig::default() };
        Box::new(LinuxCnc::connect(&config).unwrap_or_else(|e| panic!("connect: {e}")))
    } else {
        let mut lathe = MockLathe::new(MockConfig::modulathe_v2());
        for c in [Command::ResetEmergencyStop, Command::PowerOn, Command::HomeAll] {
            lathe.command(&c).unwrap_or_else(|e| panic!("{e}"));
        }
        Box::new(lathe)
    };
    let mut f = film(controller, Path::new(folder), out);
    f.play(&text(shots), &mut |f, verb, a| match verb {
        // a line typed at the machine, off camera
        "command" => {
            command(f, &Command::SetMode(OperatingMode::ManualDataInput));
            std::thread::sleep(Duration::from_millis(300));
            command(f, &Command::ManualDataInput(a[0].as_str().expect("G-code").into()));
            std::thread::sleep(Duration::from_millis(500));
        }
        "until the program ends" => program(f, a[0].as_f64().expect("speed-up")),
        _ => panic!("no step called {verb:?}"),
    });
    for e in f.h.state().machine.log().entries() {
        println!("message: {e:?}");
    }
    f.finish();
}
