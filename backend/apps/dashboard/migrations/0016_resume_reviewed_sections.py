from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('dashboard', '0015_resume_analysis_execution_id')]

    operations = [
        migrations.AddField(
            model_name='resumeonboarding',
            name='reviewed_sections',
            field=models.JSONField(default=list, blank=True),
        ),
    ]
