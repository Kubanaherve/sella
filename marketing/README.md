# Marketing assets

Social posts, company lockups and live screenshots for Sella and KUBANA Friend
TECHNOLOGIES. They were in `public/brand/company/`, which copied ~63 MB into
every web deploy and every Android/iOS bundle even though the app never loads
them. They now live here and are not served by the app.

If a post needs a public URL, upload it to the social platform or a CDN rather
than moving it back under `public/`.
