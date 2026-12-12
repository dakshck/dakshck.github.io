#[cfg(any(target_arch = "wasm32", test))]
mod snake;
#[cfg(target_arch = "wasm32")]
mod ui;
fn main() {
    #[cfg(target_arch = "wasm32")]
    ui::start();
}
