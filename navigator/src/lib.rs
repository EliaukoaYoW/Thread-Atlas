//! OS-independent, non-blocking turn selection. Native adapters own all UI
//! references, focus checks, signature verification and timers. The core
//! handles one snapshot per tick, and never sees transcript text.
use std::collections::{HashMap, VecDeque};

mod ffi;
type Stamp = u128;
const MAX_ROUNDS: u32 = 1_000_000;
const MAX_GUIDES: usize = 512;
const MAX_ROWS: usize = 128;
const LIMIT_MS: u64 = 30000;

fn number(s: &str) -> Option<u32> {
    let v = s.parse::<u32>().ok()?;
    (v > 0 && v <= MAX_ROUNDS && s == v.to_string()).then_some(v)
}
fn stamp(s: &str) -> Option<Stamp> {
    if s.len() != 32 || !s.bytes().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    u128::from_str_radix(s, 16).ok()
}
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Action {
    Wait,
    Rail(u32),
    Reveal(usize),
    PageUp,
    PageDown,
    Boundary(usize),
    Arrived,
    Unverified,
    Stalled,
    Ambiguous,
    Cancelled,
    Timeout,
}

struct Route {
    id: Stamp,
    target: u32,
    turns: u32,
    prompt: u32,
    prompts: u32,
    // Hash types are distinct. Only a complete question (q) confirms a landing.
    marks: HashMap<(u8, Stamp), u32>,
}
impl Route {
    fn parse(wire: &str, unix: u64) -> Option<Self> {
        if wire.len() > 24576 {
            return None;
        }
        let mut tokens = wire.split(' ');
        let mut header = tokens.next()?.split('-');
        if header.next()? != "atv1" {
            return None;
        }
        let id = stamp(header.next()?)?;
        let issued = header.next()?.parse::<u64>().ok()?;
        if unix.abs_diff(issued) > 60 {
            return None;
        }
        stamp(header.next()?)?; // session binding, included in the signed packet
        let target = number(header.next()?)?;
        let turns = number(header.next()?)?;
        let prompt = number(header.next()?)?;
        let prompts = number(header.next()?)?;
        if header.next().is_some()
            || target > turns
            || prompt < target
            || prompts < prompt
            || prompts - prompt < turns - target
        {
            return None;
        }
        let mut marks = HashMap::new();
        let mut complete = false;
        for (i, token) in tokens.enumerate() {
            if i >= MAX_GUIDES {
                return None;
            }
            let mut fields = token.split('-');
            let kind = match fields.next()? {
                "atq" => b'q',
                "atp" => b'p',
                "ata" => b'a',
                _ => return None,
            };
            let n = number(fields.next()?)?;
            let key = stamp(fields.next()?)?;
            if n > turns || fields.next().is_some() || marks.insert((kind, key), n).is_some() {
                return None;
            }
            complete |= n == target && kind == b'q';
        }
        complete.then_some(Route {
            id,
            target,
            turns,
            prompt,
            prompts,
            marks,
        })
    }
    fn range(&self, count: u32) -> Option<(u32, u32)> {
        if count < self.turns || count > self.prompts {
            return None;
        }
        Some((
            self.target
                .max(count.saturating_sub(self.prompts - self.prompt)),
            self.prompt.min(count - (self.turns - self.target)),
        ))
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Row {
    pub whole: Stamp,
    pub prefix: Option<Stamp>,
    pub reply: bool,
    pub visible: bool,
    pub y: i32,
}

struct Job {
    route: Route,
    started: u64,
    last_progress: u64,
    last_move: u64,
    rail: Option<(u32, u64)>,
    corrected: bool,
    best: [u32; 2],
    landing: Option<u64>,
    moves: u32,
    last: Option<Action>,
    repeats: u8,
}
impl Job {
    fn new(route: Route, now: u64) -> Self {
        Self {
            route,
            started: now,
            last_progress: now,
            last_move: now,
            rail: None,
            corrected: false,
            best: [u32::MAX; 2],
            landing: None,
            moves: 0,
            last: None,
            repeats: 0,
        }
    }
    fn step(&mut self, now: u64, rows: &[Row], count: u32) -> Action {
        use Action::*;
        if now < self.started || now - self.started >= LIMIT_MS || self.moves >= 240 {
            return Timeout;
        }
        if rows.len() > MAX_ROWS {
            return Unverified;
        }
        let t = self.route.target;
        let mut found = None;
        let mut positions = Vec::new();
        let mut has_prompt = false;
        for (idx, r) in rows.iter().enumerate() {
            if r.reply {
                continue;
            }
            has_prompt = true;
            let exact = self.route.marks.get(&(b'q', r.whole)).copied();
            let mark = exact.or_else(|| self.route.marks.get(&(b'p', r.prefix?)).copied());
            if exact == Some(t) && found.replace(idx).is_some() {
                return Ambiguous;
            }
            if let Some(n) = mark {
                positions.push((n, idx));
            }
        }
        if let Some(idx) = found {
            if rows[idx].visible {
                if now.saturating_sub(*self.landing.get_or_insert(now)) >= 40 {
                    return Arrived;
                }
                return Wait;
            }
            self.landing = None;
            return self.issue(now, Reveal(idx));
        }
        self.landing = None;
        if !has_prompt {
            for (idx, r) in rows.iter().enumerate() {
                if let Some(&n) = self.route.marks.get(&(b'a', r.whole)) {
                    positions.push((n, idx));
                }
            }
        }
        if positions.is_empty() {
            return if now.saturating_sub(self.last_progress) < 1800 {
                Wait
            } else {
                Unverified
            };
        }
        // Resolve out-of-order AX rows only if geometry confirms their order.
        let ordered = |p: &[(u32, usize)]| p.windows(2).all(|w| w[0].0 < w[1].0);
        let mut reliable = ordered(&positions);
        if !reliable {
            positions.sort_by_key(|p| rows[p.1].y);
            reliable = ordered(&positions)
                && positions
                    .windows(2)
                    .all(|w| rows[w[0].1].y < rows[w[1].1].y);
        }
        let first = positions[0].0;
        let last = positions[positions.len() - 1].0;
        if let Some((lo, hi)) = self.route.range(count) {
            match self.rail {
                None => {
                    self.rail = Some((lo, now));
                    return self.issue(now, Rail(lo));
                }
                Some((index, at)) => {
                    let elapsed = now.saturating_sub(at);
                    if !self.corrected
                        && elapsed >= 400
                        && reliable
                        && last < t
                        && index + t - last <= hi
                    {
                        self.corrected = true;
                        self.rail = Some((index + t - last, now));
                        return self.issue(now, Rail(index + t - last));
                    }
                    if elapsed < 1400 {
                        return Wait;
                    }
                }
            }
        }
        if !reliable {
            return if now.saturating_sub(self.last_progress) < 1500 {
                Wait
            } else {
                Unverified
            };
        }
        for &(n, _) in &positions {
            let side = usize::from(n > t);
            if n.abs_diff(t) < self.best[side] {
                self.best[side] = n.abs_diff(t);
                self.last_progress = now;
                self.repeats = 0;
                // Throttle repeated attempts on a stuck viewport, not fresh
                // pages that have verifiably moved closer in the same direction.
                self.last = None;
            }
        }
        if now.saturating_sub(self.last_progress) >= 5300 {
            return Stalled;
        }
        let action = if t < first {
            PageUp
        } else if t > last {
            PageDown
        } else {
            let &(n, i) = positions.iter().min_by_key(|p| p.0.abs_diff(t)).unwrap();
            // Prefix or reply matches are hints only, never a confirmed hit.
            if t == n && !rows[i].reply {
                return if now - self.last_progress < 900 {
                    Wait
                } else {
                    Unverified
                };
            }
            Boundary(i)
        };
        self.issue(now, action)
    }
    fn issue(&mut self, now: u64, action: Action) -> Action {
        if self.last == Some(action) {
            let gap = if self.repeats == 0 { 100 } else { 350 };
            if now.saturating_sub(self.last_move) < gap || self.repeats >= 4 {
                return if now.saturating_sub(self.last_move) >= 3000 {
                    Action::Stalled
                } else {
                    Action::Wait
                };
            }
            self.repeats += 1;
        } else {
            self.repeats = 0;
        }
        self.moves += 1;
        self.last_move = now;
        self.last = Some(action);
        action
    }
}

/// One coordinator per UI thread. Replacing a job invalidates every queued
/// tick of its predecessor, even if the user returns to the same destination.
#[derive(Default)]
pub struct Navigator {
    active: Option<Job>,
    seen: VecDeque<(Stamp, u64)>,
    epoch: u64,
}
impl Navigator {
    pub fn start(&mut self, wire: &str, unix: u64, now: u64) -> Option<u64> {
        let route = Route::parse(wire, unix)?;
        self.seen
            .retain(|(_, at)| now.saturating_sub(*at) <= 121000);
        if self.seen.len() >= 512 || self.seen.iter().any(|(v, _)| *v == route.id) {
            return None;
        }
        self.seen.push_back((route.id, now));
        self.epoch = self.epoch.checked_add(1)?;
        self.active = Some(Job::new(route, now));
        Some(self.epoch)
    }
    pub fn cancel(&mut self, epoch: u64) {
        if epoch == self.epoch {
            self.active = None
        }
    }
    pub fn step(&mut self, epoch: u64, now: u64, rows: &[Row], buttons: u32) -> Action {
        if epoch != self.epoch {
            return Action::Cancelled;
        }
        let Some(job) = self.active.as_mut() else {
            return Action::Cancelled;
        };
        let a = job.step(now, rows, buttons);
        if matches!(
            a,
            Action::Arrived
                | Action::Stalled
                | Action::Timeout
                | Action::Ambiguous
                | Action::Unverified
        ) {
            self.active = None;
        }
        a
    }
}
