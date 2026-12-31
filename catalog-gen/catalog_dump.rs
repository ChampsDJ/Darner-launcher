// Darner launcher: writes the F1 menu's catalog (its tabs, rows, values and where each is kept) as JSON, from Darner's own code.
// Not part of Darner. `regen.ps1` copies this file into darner-pc for one test run and takes it out again.
use super::base::game::settings::{Page, SETTINGS, When};
use super::extra::{self, STARTS, Store};
use darner_game::settings as native;

fn t(key: &str) -> String {
    super::base::core::i18n::lookup(key).unwrap_or("").to_owned()
}

fn j(s: &str) -> String {
    let mut o = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            '\t' => o.push_str("\\t"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

fn opt(s: Option<&str>) -> String {
    s.map_or("null".into(), j)
}

fn when(w: When) -> String {
    match w {
        When::Now => "{\"at\":\"now\"}".into(),
        When::Reset => "{\"at\":\"reset\"}".into(),
        When::Start(why) => format!("{{\"at\":\"start\",\"why\":{}}}", j(why)),
    }
}

fn native_when(w: native::When) -> String {
    match w {
        native::When::Now => "{\"at\":\"now\"}".into(),
        native::When::Reset => "{\"at\":\"reset\"}".into(),
        native::When::Start(why) => format!("{{\"at\":\"start\",\"why\":{}}}", j(why)),
    }
}

/// Darner's own names for two rows whose setting has another name (`base/ours.rs` NAMES).
fn native_name(row: &str) -> &str {
    match row {
        "sharpener" => "upscaler_sharpener",
        "screen_gradient" => "dark_edges",
        other => other,
    }
}

#[test]
fn dump_catalog() {
    let out = std::env::var("CATALOG_OUT").expect("CATALOG_OUT");
    let mut s = String::from("{\n");

    // Tabs and sections, in F1's order.
    s.push_str("\"layout\":[\n");
    let mut first_tab = true;
    for (tab, sections) in super::look::LAYOUT_FOR_DUMP {
        if !first_tab {
            s.push_str(",\n");
        }
        first_tab = false;
        s.push_str(&format!("{{\"tab\":{},\"label\":{},\"sections\":[", j(tab), j(&t(tab))));
        let secs: Vec<String> = sections
            .iter()
            .map(|(id, keys)| {
                let ks: Vec<String> = keys.iter().map(|k| j(k)).collect();
                format!("{{\"id\":{},\"label\":{},\"keys\":[{}]}}", j(id), j(&t(id)), ks.join(","))
            })
            .collect();
        s.push_str(&secs.join(","));
        s.push_str("]}");
    }
    s.push_str("\n],\n");

    // The settings of settings.ini as F1 lists them (the plain keys of the layout, and the untested ones).
    s.push_str("\"options\":[\n");
    let opts: Vec<String> = SETTINGS
        .iter()
        .map(|d| {
            let ch: Vec<String> = d.choices.iter().map(|c| format!("{{\"text\":{},\"value\":{}}}", j(c.text), c.value)).collect();
            format!(
                "{{\"key\":{},\"page\":{},\"label\":{},\"about\":{},\"when\":{},\"env\":{},\"layerDefault\":{},\"simple\":{},\"choices\":[{}]}}",
                j(d.key),
                j(match d.page {
                    Page::Picture => "picture",
                    Page::Untested => "untested",
                }),
                j(d.label),
                j(d.about),
                when(d.when),
                opt(d.env),
                opt(d.target.layer_default()),
                super::look::simple(d.key),
                ch.join(",")
            )
        })
        .collect();
    s.push_str(&opts.join(",\n"));
    s.push_str("\n],\n");

    // Every setting this program keeps in settings.ini, with its section.
    s.push_str("\"native\":[\n");
    let nat: Vec<String> = native::SETTINGS
        .iter()
        .map(|d| {
            let ch: Vec<String> = d.choices.iter().map(|c| j(c.text)).collect();
            format!(
                "{{\"key\":{},\"section\":{},\"label\":{},\"when\":{},\"env\":{},\"choices\":[{}]}}",
                j(d.key),
                j(match d.page {
                    native::Page::Picture => "picture",
                    native::Page::Untested => "untested",
                }),
                j(d.label),
                native_when(d.when),
                opt(d.env),
                ch.join(",")
            )
        })
        .collect();
    s.push_str(&nat.join(",\n"));
    s.push_str("\n],\n");

    // The rows of the menu's own file (and of controls.ini).
    s.push_str("\"rows\":[\n");
    let rows: Vec<String> = STARTS
        .iter()
        .map(|st| {
            let nkey = native_name(st.key);
            let nat = native::SETTINGS.iter().find(|d| d.key == nkey);
            // For a row that is a setting of settings.ini: which of the setting's choices each of its values is (null: default).
            let mapped: Vec<String> = st
                .values
                .iter()
                .map(|(v, n)| {
                    let to = nat.map(|d| super::base::ours::choice_for_dump(st.key, v, d));
                    let to = match to {
                        None => "\"-\"".to_owned(),
                        Some(None) => "\"?\"".to_owned(),
                        Some(Some(None)) => "null".to_owned(),
                        Some(Some(Some(i))) => j(nat.unwrap().choices[i].text),
                    };
                    format!("{{\"v\":{},\"name\":{},\"ini\":{}}}", j(v), j(extra::name(n)), to)
                })
                .collect();
            let store = match st.store {
                Store::Menu if nat.is_some() => "settings",
                Store::Menu => "menu",
                Store::Controls => "controls",
            };
            let ready = !super::lighting::locked(st.key) && (super::base::ready::start(st.key) || nat.is_some());
            format!(
                "{{\"key\":{},\"store\":{},\"nativeKey\":{},\"ready\":{},\"locked\":{},\"hasHere\":{},\"why\":{},\"fine\":{},\"atOnce\":{},\"begin\":{},\"first\":{},\"label\":{},\"about\":{},\"values\":[{}]}}",
                j(st.key),
                j(store),
                opt(nat.map(|d| d.key)),
                ready,
                super::lighting::locked(st.key),
                opt(super::base::ready::has_here(st.key)),
                opt(super::base::at_once::why(st.key)),
                extra::FINE.contains(&st.key),
                super::base::at_once::is(st.key),
                super::base::begin::has(st.key),
                opt(st.first),
                j(&t(&format!("look.start.{}.label", st.key))),
                j(&t(&format!("look.start.{}.about", st.key))),
                mapped.join(",")
            )
        })
        .collect();
    s.push_str(&rows.join(",\n"));
    s.push_str("\n],\n");

    // DLSS 5's rows (`neural.rs`): two are settings of settings.ini, the rest are kept in dlss5.ini (every key written each time).
    s.push_str("\"dlss5\":[\n");
    let nr: Vec<String> = super::neural::rows()
        .map(|k| {
            let r = super::neural::row(k);
            let vals: Vec<String> = r.values.iter().map(|v| j(v)).collect();
            let setting = match k {
                "enabled" => Some("neural_rendering"),
                "resolution" => Some("neural_rendering_scale"),
                _ => None,
            };
            format!(
                "{{\"key\":{},\"label\":{},\"about\":{},\"setting\":{},\"default\":{},\"values\":[{}]}}",
                j(k),
                j(&super::neural::label(k)),
                j(&r.help),
                opt(setting),
                super::neural::default_index(k),
                vals.join(",")
            )
        })
        .collect();
    s.push_str(&nr.join(",\n"));
    s.push_str("\n]\n}\n");
    std::fs::write(out, s).unwrap();
}
