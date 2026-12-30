use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
  let manifest_dir = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").expect("missing CARGO_MANIFEST_DIR"));
  let core_dir = manifest_dir.join("../hex_core");
  let dll = core_dir.join("hex_core.dll");
  let import_lib = core_dir.join("hex_core.lib");
  assert!(dll.is_file() && import_lib.is_file(), "build hex_core with Blood 0.0.26 before building Tauri");
  println!("cargo:rustc-link-search=native={}", core_dir.display());
  println!("cargo:rustc-link-lib=dylib=hex_core");
  println!("cargo:rerun-if-changed={}", dll.display());
  println!("cargo:rerun-if-changed={}", import_lib.display());
  println!("cargo:rerun-if-changed=build.rs");

  let out_dir = PathBuf::from(env::var_os("OUT_DIR").expect("missing OUT_DIR"));
  let target_dir = out_dir.ancestors().nth(3).expect("missing Cargo profile directory");
  let deps_dir = target_dir.join("deps");
  fs::create_dir_all(&deps_dir).expect("failed to create Cargo deps directory");
  fs::copy(&dll, target_dir.join("hex_core.dll")).expect("failed to stage hex_core.dll beside the app");
  fs::copy(&dll, deps_dir.join("hex_core.dll")).expect("failed to stage hex_core.dll beside the tests");

  tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
    tauri_build::AppManifest::new().commands(&["set_display_mode", "center_cursor", "quit_game", "core_bootstrap", "core_route"]),
  )).expect("failed to build Tauri configuration");
}
