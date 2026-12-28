use atlas_navigator::{Action::*, Navigator, Row};
fn wire(id: u128, t: u32) -> String {
    let mut w = format!("atv1-{id:032x}-1000-{id:032x}-{t}-100-{t}-100");
    for i in 1..=100 {
        w.push_str(&format!(" atq-{i}-{i:032x}"));
    }
    w
}
fn question(n: u128) -> Row {
    Row {
        whole: n,
        prefix: None,
        visible: true,
        reply: false,
        y: n as i32,
    }
}
#[test]
fn long_bidirectional_and_confirmation() {
    let mut nav = Navigator::default();
    for i in 1..=100 {
        let (from, to, dir) = if i % 2 == 0 {
            (1, 100, PageDown)
        } else {
            (100, 1, PageUp)
        };
        let mut now = i * 24000;
        let epoch = nav.start(&wire(i as u128, to), 1000, now).unwrap();
        for j in 0..99 {
            let n = if from == 1 { from + j } else { from - j };
            assert_eq!(nav.step(epoch, now, &[question(n)], 0), dir);
            now += 140;
        }
        let mut row = question(to as u128);
        row.visible = false;
        assert_eq!(nav.step(epoch, now, &[row], 0), Reveal(0));
        row.visible = true;
        assert_eq!(nav.step(epoch, now + 50, &[row], 0), Wait);
        assert_eq!(nav.step(epoch, now + 100, &[row], 0), Arrived);
        assert_eq!(nav.step(epoch, now + 200, &[row], 0), Cancelled);
    }
}
#[test]
fn advance_on_progress_and_back_off_on_stale_frames() {
    let mut nav = Navigator::default();
    let id = nav.start(&wire(1, 1), 1000, 0).unwrap();
    assert_eq!(nav.step(id, 0, &[question(100)], 0), PageUp);
    assert_eq!(nav.step(id, 32, &[question(98)], 0), PageUp);
    assert_eq!(nav.step(id, 64, &[question(98)], 0), Wait);
    assert_eq!(nav.step(id, 96, &[question(96)], 0), PageUp);
    assert_eq!(nav.step(id, 128, &[question(98)], 0), Wait);
}
#[test]
fn reject_malformed_expired_and_replayed() {
    let mut n = Navigator::default();
    for bad in [
        String::new(),
        wire(1, 101),
        wire(2, 0),
        wire(3, 3) + " atq-4-00000000000000000000000000000003",
        wire(3, 4).replace("atv1", "atv2"),
        "z".repeat(25000),
    ] {
        assert!(n.start(&bad, 1000, 0).is_none());
    }
    assert!(n.start(&wire(1, 1), 1090, 1).is_none());
    assert!(n.start(&wire(1, 1), 1000, 5).is_some());
    assert!(n.start(&wire(1, 1), 1000, 6).is_none());
}
#[test]
fn rapid_a_b_a_and_cancel() {
    let mut n = Navigator::default();
    let a = n.start(&wire(1, 1), 1000, 1).unwrap();
    let b = n.start(&wire(2, 80), 1000, 2).unwrap();
    let c = n.start(&wire(3, 1), 1000, 3).unwrap();
    n.cancel(b);
    assert_eq!(n.step(a, 4, &[question(50)], 100), Cancelled);
    assert_eq!(n.step(b, 4, &[question(50)], 100), Cancelled);
    assert_eq!(n.step(c, 4, &[question(50)], 100), Rail(1));
    n.cancel(c);
    assert_eq!(n.step(c, 5, &[question(50)], 100), Cancelled);
}
#[test]
fn rail_rechecks_first_prompt_and_corrects_once() {
    let mut n = Navigator::default();
    let w = wire(1, 30).replace("-30-100-30-100", "-30-100-33-106");
    let e = n.start(&w, 1000, 0).unwrap();
    assert_eq!(n.step(e, 0, &[question(70)], 103), Rail(30));
    assert_eq!(n.step(e, 100, &[question(28)], 103), Wait);
    assert_eq!(n.step(e, 500, &[question(28)], 103), Rail(32));
    assert_eq!(
        n.step(e, 600, &[question(30), question(30)], 103),
        Ambiguous
    );
}
#[test]
fn quotes_wrong_chat_and_missing_rows() {
    let mut n = Navigator::default();
    let w = wire(1, 30) + " ata-30-00000000000000000000000000000123";
    let e = n.start(&w, 1000, 0).unwrap();
    let reply = Row {
        reply: true,
        ..question(0x123)
    };
    assert_eq!(n.step(e, 0, &[reply], 0), Boundary(0));
    assert_eq!(n.step(e, 20, &[], 100), Wait);
    assert_eq!(n.step(e, 2500, &[question(12345), reply], 100), Unverified);
}
#[test]
fn progress_in_a_gap_and_stall_recovery() {
    let mut n = Navigator::default();
    let e = n.start(&wire(1, 77), 1000, 0).unwrap();
    assert_eq!(n.step(e, 0, &[question(80), question(33)], 0), Boundary(0));
    assert_eq!(
        n.step(e, 370, &[question(76), question(80)], 0),
        Boundary(0)
    );
    assert_eq!(n.step(e, 6000, &[question(76), question(80)], 0), Stalled);
    let e = n.start(&wire(2, 33), 1000, 7000).unwrap();
    assert_eq!(n.step(e, 7000, &[question(80)], 0), PageUp);
    assert_eq!(n.step(e, 37000, &[question(80)], 0), Timeout);
}
