# Extensions folder

Extensions of this project: a Django app in `apps/<name>/` or a plain module in `modules/<name>/`, switched on by its `__cfg__.py`.
A broken one stops `python manage.py check` (`django_cfg.E082`).

An extension that several projects share is better a Python package named in `DjangoConfig.extensions`:
https://djangocfg.cmdop.ai/extensions/installed-extensions/

`.archive/` holds old examples; they are not loaded.
