from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('dashboard', '0012_resume_file_size')]
    operations = [
        migrations.AddField(
            model_name='resumeonboarding',
            name='cancelled_submission_id',
            field=models.UUIDField(null=True),
        ),
    ]
