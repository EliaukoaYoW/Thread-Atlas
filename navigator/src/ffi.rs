//! Small C ABI for host adapters. No native handles are held in Rust.
use super::{stamp, Action, Navigator, Row, MAX_ROWS};
use std::{
    cell::RefCell,
    ffi::{c_char, CStr},
};

thread_local! {static NAV:RefCell<Navigator> = RefCell::new(Navigator::default());}
#[repr(C)]
pub struct Decision {
    pub kind: u32,
    pub index: u32,
}

#[no_mangle]
pub unsafe extern "C" fn atlas_start(text: *const c_char, unix: u64, now: u64) -> u64 {
    if text.is_null() {
        return 0;
    }
    let Ok(wire) = CStr::from_ptr(text).to_str() else {
        return 0;
    };
    NAV.with(|n| n.borrow_mut().start(wire, unix, now).unwrap_or(0))
}
#[no_mangle]
pub extern "C" fn atlas_cancel(epoch: u64) {
    NAV.with(|n| n.borrow_mut().cancel(epoch));
}
fn rows(s: &str) -> Option<Vec<Row>> {
    if s.len() > 12288 {
        return None;
    }
    let mut list = vec![];
    for line in s.lines() {
        if list.len() >= MAX_ROWS {
            return None;
        }
        let mut parts = line.split(',');
        let reply = match parts.next()? {
            "q" => false,
            "a" => true,
            _ => return None,
        };
        let whole = stamp(parts.next()?)?;
        let prefix = match parts.next()? {
            "-" => None,
            k => Some(stamp(k)?),
        };
        let visible = match parts.next()? {
            "1" => true,
            "0" => false,
            _ => return None,
        };
        let y = parts.next()?.parse().ok()?;
        if parts.next().is_some() {
            return None;
        }
        list.push(Row {
            whole,
            prefix,
            reply,
            visible,
            y,
        });
    }
    Some(list)
}

#[no_mangle]
pub unsafe extern "C" fn atlas_step(
    epoch: u64,
    now: u64,
    text: *const c_char,
    buttons: u32,
) -> Decision {
    use Action::*;
    let input = if text.is_null() {
        None
    } else {
        CStr::from_ptr(text).to_str().ok().and_then(rows)
    };
    let a = match input {
        None => {
            atlas_cancel(epoch);
            Unverified
        }
        Some(r) => NAV.with(|n| n.borrow_mut().step(epoch, now, &r, buttons)),
    };
    let (kind, index) = match a {
        Wait => (0, 0),
        Rail(i) => (1, i),
        Reveal(i) => (2, i as u32),
        PageUp => (3, 0),
        PageDown => (4, 0),
        Boundary(i) => (5, i as u32),
        Arrived => (6, 0),
        Unverified => (7, 0),
        Stalled => (8, 0),
        Ambiguous => (9, 0),
        Cancelled => (10, 0),
        Timeout => (11, 0),
    };
    Decision { kind, index }
}
