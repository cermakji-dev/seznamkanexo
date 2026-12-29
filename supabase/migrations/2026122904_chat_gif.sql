-- Private chat only. Keep the existing object policies and limits.
update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types,'image/gif')
where id='chat-media' and allowed_mime_types is not null
  and not ('image/gif'=any(allowed_mime_types));
