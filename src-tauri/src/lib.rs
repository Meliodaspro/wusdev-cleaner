mod activity;
mod apps;
mod cleanup;
mod history;
mod monitor;
mod scan;
mod services;
mod startup;

pub fn run() {
    if unsafe { libc::geteuid() } == 0 {
        eprintln!("Run WusDev Cleaner as a regular user.");
        return;
    }
    tauri::Builder::default()
        .manage(apps::Pending::default())
        .manage(activity::Samples::default())
        .manage(cleanup::Plans::default())
        .manage(scan::Control::default())
        .invoke_handler(tauri::generate_handler![
            monitor::snapshot,
            startup::startup_list,
            startup::startup_switch,
            history::history_list,
            history::history_add,
            history::history_clear,
            apps::applications,
            apps::preview_uninstall,
            apps::uninstall,
            apps::discard_uninstall,
            activity::processes,
            activity::terminate,
            activity::units,
            activity::unit_action,
            services::inventory,
            services::change_state,
            cleanup::cleanup_preview,
            cleanup::cleanup_apply,
            scan::start,
            scan::cancel
        ])
        .run(tauri::generate_context!())
        .expect("Tauri runtime failed");
}
