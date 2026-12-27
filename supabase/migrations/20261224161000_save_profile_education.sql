CREATE FUNCTION public.save_profile_education(profile_email text, education_records jsonb, removed_ids bigint[])
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    profile_id bigint;
    education_record jsonb;
    record_id bigint;
BEGIN
    SELECT id INTO STRICT profile_id
    FROM public.user_info
    WHERE email = profile_email
    FOR UPDATE;

    FOR education_record IN SELECT value FROM jsonb_array_elements(education_records)
    LOOP
        record_id := (education_record->>'id')::bigint;
        IF record_id IS NULL THEN
            INSERT INTO public.user_educations (user_id, dedup_key, user_edited)
            VALUES (profile_id, 'manual:' || gen_random_uuid()::text, true)
            RETURNING id INTO record_id;
        END IF;

        UPDATE public.user_educations
        SET degree = nullif(education_record->>'degree', ''),
            major = nullif(education_record->>'major', ''),
            institution = nullif(education_record->>'institution', ''),
            start_year = nullif(education_record->>'start_year', ''),
            end_year = nullif(education_record->>'end_year', ''),
            graduated = (education_record->>'graduated')::boolean,
            gpa = nullif(education_record->>'gpa', ''),
            honors = nullif(education_record->>'honors', ''),
            activities = education_record->'activities'
        WHERE id = record_id AND user_id = profile_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Education record does not belong to this profile'
                USING ERRCODE = '22023';
        END IF;
    END LOOP;

    DELETE FROM public.user_educations
    WHERE user_id = profile_id AND id = ANY(removed_ids);

    UPDATE public.user_info SET education = '[]' WHERE id = profile_id;

    RETURN (
        SELECT coalesce(jsonb_agg(to_jsonb(education) - 'user_id' - 'created_at'), '[]'::jsonb)
        FROM public.user_educations AS education
        WHERE user_id = profile_id
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_profile_education(text, jsonb, bigint[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_profile_education(text, jsonb, bigint[]) TO service_role;
