use anyhow::Result;

use walkdir::DirEntry;

use crate::{
    api::releases::Release,
    sourcemaps::{
        inject::{inject_impl, EventReleaseSource, InjectArgs},
        source_pairs::SourcePair,
    },
};

pub fn inject(args: &InjectArgs, existing_release: Option<&Release>) -> Result<Vec<SourcePair>> {
    args.validate()?;
    inject_impl(
        args,
        is_javascript_file,
        existing_release,
        EventReleaseSource::EmbeddedInChunk,
    )
}

pub fn is_javascript_file(entry: &DirEntry) -> bool {
    entry.file_type().is_file()
        && entry
            .path()
            .extension()
            .is_some_and(|ext| ext == "js" || ext == "mjs" || ext == "cjs")
}

pub fn is_stylesheet_file(entry: &DirEntry) -> bool {
    entry.file_type().is_file() && entry.path().extension().is_some_and(|ext| ext == "css")
}
