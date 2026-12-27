pub mod api_types;
pub mod config;
pub mod error;
mod git;
mod guard;
pub mod identity;
pub mod pages;
mod routes;
mod web_app;
pub mod wiki;

pub use routes::build_app;
