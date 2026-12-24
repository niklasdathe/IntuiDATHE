//! Films an egui app: steps it with a fixed clock, finds the controls by their labels, moves
//! a pointer to them as a hand would, and keeps every frame as a picture.
//!
//! A shot is a folder of JPEG frames and a `shot.json` with the pointer of each frame and the
//! places the film zooms in on. Nothing here knows where a control is on the screen, so a
//! changed layout needs no change here; a renamed control stops the recording with its name.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::mpsc::{sync_channel, SyncSender};
use std::thread::{sleep, JoinHandle};
use std::time::{Duration, Instant};

use egui::{Pos2, Rect};
use egui_kittest::kittest::{By, NodeT, Queryable};
use egui_kittest::Harness;
use serde_json::{json, Value};

/// Frames per second of the recorded clock.
pub const FPS: f32 = 30.0;

struct Shot {
    name: String,
    frames: usize,
    pointer: Vec<[f32; 3]>,
    marks: BTreeMap<String, Value>,
}

/// An app being filmed.
pub struct Film<S: 'static> {
    /// The app.
    pub h: Harness<'static, S>,
    out: PathBuf,
    shot: Option<Shot>,
    at: Pos2,
    down: bool,
    save: Option<SyncSender<(PathBuf, image::RgbaImage)>>,
    writer: Option<JoinHandle<()>>,
}

impl<S> Film<S> {
    /// Films `h` into folders below `out`.
    pub fn new(h: Harness<'static, S>, out: PathBuf) -> Self {
        let (save, frames) = sync_channel::<(PathBuf, image::RgbaImage)>(4);
        let writer = std::thread::spawn(move || {
            for (path, img) in frames {
                let rgb = image::DynamicImage::ImageRgba8(img).to_rgb8();
                let file = std::fs::File::create(&path).expect("frame file");
                image::codecs::jpeg::JpegEncoder::new_with_quality(std::io::BufWriter::new(file), 93)
                    .encode_image(&rgb)
                    .expect("frame");
            }
        });
        Self {
            h,
            out,
            shot: None,
            at: Pos2::new(640.0, 700.0),
            down: false,
            save: Some(save),
            writer: Some(writer),
        }
    }

    /// Starts the shot `name`; frames are kept until [`Self::end`].
    pub fn begin(&mut self, name: &str) {
        let dir = self.out.join(name);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("shot folder");
        eprintln!("shot {name}");
        self.shot = Some(Shot {
            name: name.into(),
            frames: 0,
            pointer: Vec::new(),
            marks: BTreeMap::new(),
        });
    }

    /// Ends the shot and writes its `shot.json`.
    pub fn end(&mut self) {
        let Some(s) = self.shot.take() else { return };
        let size = self.h.ctx.content_rect().size();
        let v = json!({"frames": s.frames, "fps": FPS, "size": [size.x, size.y],
                       "pointer": s.pointer, "marks": s.marks});
        let file = self.out.join(&s.name).join("shot.json");
        std::fs::write(file, v.to_string()).expect("shot.json");
        eprintln!("  {} frames", s.frames);
    }

    /// One frame of the app's clock, kept while a shot runs.
    pub fn frame(&mut self) {
        self.h.step();
        let Some(s) = &mut self.shot else { return };
        s.frames += 1;
        s.pointer
            .push([self.at.x, self.at.y, f32::from(u8::from(self.down))]);
        let path = self.out.join(&s.name).join(format!("{:05}.jpg", s.frames - 1));
        let img = self.h.render().expect("render");
        if let Some(save) = &self.save {
            save.send((path, img)).expect("writer");
        }
    }

    /// `seconds` of the app's clock.
    pub fn run(&mut self, seconds: f32) {
        for _ in 0..(seconds * FPS).round() as usize {
            self.frame();
        }
    }

    /// Lets the app work in real time, off camera, until `done`.
    pub fn wait(&mut self, what: &str, limit_s: u64, mut done: impl FnMut(&Harness<'static, S>) -> bool) {
        let t0 = Instant::now();
        loop {
            self.h.step();
            if done(&self.h) {
                return;
            }
            assert!(t0.elapsed().as_secs() < limit_s, "waited {limit_s} s for: {what}");
            sleep(Duration::from_millis(20));
        }
    }

    /// Where the control in view is that is called `label`, else one out of view, else the first whose label contains it,
    /// else the first that shows it as its value (a list without a name of its own).
    pub fn find(&self, label: &str) -> Option<Rect> {
        let view = self.h.ctx.content_rect();
        let named: Vec<Rect> = self.h.query_all_by_label(label).map(|n| n.rect()).collect();
        let seen = named.iter().find(|r| view.contains(r.center()));
        seen.or(named.first())
            .copied()
            .or_else(|| self.h.query_all_by_label_contains(label).next().map(|n| n.rect()))
            .or_else(|| {
                let shows = By::new().predicate(|n| n.value().is_some_and(|v| v.contains(label)));
                self.h.query_all(shows).next().map(|n| n.rect())
            })
    }

    fn must(&self, label: &str) -> Rect {
        self.find(label).unwrap_or_else(|| {
            panic!("no control named {label:?}: was it renamed? Its name is in this recorder's main.rs")
        })
    }

    /// Remembers where `label` is at this frame, for the film to zoom in on.
    pub fn mark(&mut self, name: &str, label: &str) {
        let r = self.must(label);
        self.mark_rect(name, r);
    }

    /// Remembers a place at this frame.
    pub fn mark_rect(&mut self, name: &str, r: Rect) {
        if let Some(s) = &mut self.shot {
            let v = json!({"frame": s.frames, "rect": [r.left(), r.top(), r.width(), r.height()]});
            s.marks.insert(name.into(), v);
        }
    }

    /// Moves the pointer to `to` with a hand's slow start and stop.
    pub fn move_to(&mut self, to: Pos2, seconds: f32) {
        let (from, n) = (self.at, (seconds * FPS).round().max(1.0) as usize);
        for i in 1..=n {
            let t = i as f32 / n as f32;
            self.at = from + (to - from) * (t * t * (3.0 - 2.0 * t));
            self.h.event(egui::Event::PointerMoved(self.at));
            self.frame();
        }
    }

    fn button(&mut self, pressed: bool) {
        self.down = pressed;
        self.h.event(egui::Event::PointerButton {
            pos: self.at,
            button: egui::PointerButton::Primary,
            pressed,
            modifiers: egui::Modifiers::NONE,
        });
        self.frame();
        self.frame();
    }

    /// Clicks at a place.
    pub fn click_at(&mut self, p: Pos2) {
        self.move_to(p, 0.6);
        self.button(true);
        self.button(false);
    }

    /// Clicks the control named `label`.
    pub fn click(&mut self, label: &str) {
        let r = self.must(label);
        // a click a little right of a long label's start looks like a hand's, and hits
        let x = r.center().x.min(r.left() + 60.0);
        self.click_at(Pos2::new(x, r.center().y));
    }

    /// Drags from the pointer's place by `by`.
    pub fn drag(&mut self, from: Pos2, by: egui::Vec2, seconds: f32) {
        self.move_to(from, 0.5);
        self.button(true);
        self.move_to(from + by, seconds);
        self.button(false);
    }

    /// Types into the field named `label`, one key after another.
    pub fn type_into(&mut self, label: &str, text: &str) {
        self.click(label);
        for c in text.chars() {
            self.h.event(egui::Event::Text(c.to_string()));
            self.run(0.1);
        }
    }

    /// Runs the steps of a shot list (`shots/*.json`): `[verb, arguments...]`, with places in
    /// points and times in seconds of film. `other` does the verbs only one app has.
    pub fn play(&mut self, steps: &Value, other: &mut dyn FnMut(&mut Self, &str, &[Value])) {
        for step in steps.as_array().expect("a list of steps") {
            let step = step.as_array().expect("a step is [verb, arguments...]");
            let (verb, a) = (step[0].as_str().expect("verb"), &step[1..]);
            let text = |i: usize| a[i].as_str().unwrap_or_else(|| panic!("{step:?}: text expected"));
            let num = |i: usize| a[i].as_f64().unwrap_or_else(|| panic!("{step:?}: number expected")) as f32;
            match verb {
                "begin" => self.begin(text(0)),
                "end" => self.end(),
                "run" => self.run(num(0)),
                "click" => self.click(text(0)),
                "click if there" => {
                    if self.find(text(0)).is_some() {
                        self.click(text(0));
                    }
                }
                "mark" => self.mark(text(0), text(1)),
                "move" => self.move_to(Pos2::new(num(0), num(1)), num(2)),
                "drag" => {
                    let from = Pos2::new(num(0), num(1));
                    self.drag(from, egui::vec2(num(2), num(3)), num(4));
                }
                "type" => self.type_into(text(0), text(1)),
                "key" => {
                    // a key for the app, not for the control clicked last
                    self.h.ctx.memory_mut(|m| {
                        if let Some(id) = m.focused() {
                            m.surrender_focus(id);
                        }
                    });
                    let key = egui::Key::from_name(text(0)).expect("key name");
                    self.h.key_press(key);
                    self.frame();
                }
                "wait" => {
                    let label = text(0);
                    self.wait(label, 120, |h| h.query_all_by_label_contains(label).next().is_some());
                }
                "scroll to" => {
                    self.h.query_all_by_label_contains(text(0)).next().expect("control").scroll_to_me();
                    self.run(0.3);
                }
                _ => other(self, verb, a),
            }
        }
    }

    /// Waits for the last frames to be on disk.
    pub fn finish(mut self) {
        self.save = None;
        if let Some(w) = self.writer.take() {
            w.join().expect("writer");
        }
    }
}
