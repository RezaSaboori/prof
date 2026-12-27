from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('dashboard', '0011_retire_simulated_resume_profile')]
    operations = [
        migrations.AddField(
            model_name='resumeonboarding',
            name='file_size',
            field=models.PositiveIntegerField(null=True),
        ),
    ]
