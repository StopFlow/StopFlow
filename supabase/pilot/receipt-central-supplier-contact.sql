-- Pass only the five contact fields supported by the existing central supplier API.
SET LOCAL statement_timeout='15s';SET LOCAL lock_timeout='3s';
DO $fix$ DECLARE src text;before text=$old$'contact_details',info$old$;after text=$new$'contact_details',jsonb_build_object('email',coalesce(info->>'email',''),'phone',coalesce(info->>'phone',''),'address',coalesce(info->>'address',''),'vat_number',coalesce(info->>'vat_number',''),'contact_name',coalesce(info->>'contact_name',''))$new$;BEGIN
 SELECT pg_get_functiondef('private.pilot_publish_receipt(uuid,text,uuid)'::regprocedure) INTO src;
 IF position(before IN src)>0 THEN EXECUTE replace(src,before,after);ELSIF position(after IN src)=0 THEN RAISE EXCEPTION 'SUPPLIER_CONTACT_SOURCE_CHANGED';END IF;
END $fix$;
