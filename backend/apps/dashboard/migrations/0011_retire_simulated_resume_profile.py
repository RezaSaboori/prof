from django.db import migrations


def reset_simulated_progress(apps, schema_editor):
    Resume = apps.get_model('dashboard', 'ResumeOnboarding')
    synthetic = Resume.objects.using(schema_editor.connection.alias).filter(
        profile_id__isnull=True, phase__in=('processing', 'review'),
    )
    synthetic.exclude(content='').update(
        phase='failed', error='send_failed', next_check_at=None,
        confirmed_at=None, notice_seen_at=None,
    )
    synthetic.update(
        phase='idle', source='', filename='', content='', draft_id=None,
        next_check_at=None, confirmed_at=None, notice_seen_at=None,
    )


class Migration(migrations.Migration):
    dependencies = [('dashboard', '0010_resume_onboarding')]
    operations = [
        migrations.RunPython(reset_simulated_progress, migrations.RunPython.noop),
        migrations.RemoveField(model_name='resumeonboarding', name='simulated_profile'),
    ]
