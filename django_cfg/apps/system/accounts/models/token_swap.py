"""Which refresh token took the place of which."""
from django.db import models


class RefreshTokenSwap(models.Model):
    """One swap of a refresh token: enough to sign the same successor again, never a token.

    Written only while ``JWTConfig.refresh_reuse_grace_seconds`` is set. The successor repeats every other claim of
    the token it replaced, so these three are all it takes. Expired rows go with the daily token cleanup.
    """

    jti = models.CharField(max_length=255, primary_key=True, help_text="The token that was swapped.")
    successor_jti = models.CharField(max_length=255)
    successor_iat = models.BigIntegerField()
    successor_exp = models.BigIntegerField()
    swapped_at = models.DateTimeField()
    expires_at = models.DateTimeField(db_index=True, help_text="When the swapped token itself runs out.")

    class Meta:
        app_label = "django_cfg_accounts"
        verbose_name = "Refresh token swap"
        verbose_name_plural = "Refresh token swaps"

    def __str__(self) -> str:
        return f"{self.jti} -> {self.successor_jti}"
